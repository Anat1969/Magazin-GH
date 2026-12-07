import { useEffect, useRef, useState } from 'react';
import { supabase, SUPABASE_URL, TABLE } from '../supabase';

// The photographer's fixed style, the same line mahut-generate adds to every prompt.
export const PHOTO_BASE =
  'Documentary realism, professional architecture photography, high-key, airy, soft natural light, generous white space, no text.';

export function fullPrompt(article, scene) {
  const s = (scene ?? article.visual_prompt ?? '').trim() ||
    `Documentary architectural photograph of one space that embodies the idea "${article.title}": ${article.subtitle || ''}`;
  return `${s.replace(/\.\s*$/, '')}. ${PHOTO_BASE} Landscape 16:9, no people in focus.`;
}

// Shrinks a picture to at most 2000px wide JPEG, so the frame loads fast.
async function toJpeg(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.88));
}

export default function ImagePanel({ article, onToast, reload }) {
  const [scene, setScene] = useState(article.visual_prompt || '');
  const [busy, setBusy] = useState('');
  const fileRef = useRef(null);
  useEffect(() => setScene(article.visual_prompt || ''), [article.id, article.visual_prompt]);

  const prompt = fullPrompt(article, scene);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      onToast('הפרומפט הועתק');
    } catch {
      onToast('לא הצלחתי להעתיק. מסמנים את הטקסט ומעתיקים ידנית');
    }
  };

  const upload = async (file) => {
    if (!file) return;
    setBusy('upload');
    try {
      const blob = await toJpeg(file);
      const path = `uploads/${article.id}-${Date.now().toString(36)}.jpg`;
      const { error } = await supabase.storage.from('mahut-media').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (error) throw error;
      const image_url = `${SUPABASE_URL}/storage/v1/object/public/mahut-media/${path}`;
      const { error: e2 } = await supabase.from(TABLE).update({ image_url, visual_prompt: scene || article.visual_prompt }).eq('id', article.id);
      if (e2) throw e2;
      onToast('התמונה נכנסה למסגרת');
      reload();
    } catch (e) {
      onToast('ההעלאה נכשלה: ' + (e.message || e));
    } finally {
      setBusy('');
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const reshoot = async () => {
    setBusy('shoot');
    const { data, error } = await supabase.functions.invoke('mahut-generate', { body: { action: 'image', id: article.id, prompt: scene || undefined } });
    setBusy('');
    let msg = data?.error;
    if (error && !msg) {
      try { msg = (await error.context.json()).error; } catch { msg = error.message; }
    }
    if (msg) return onToast(/balance|locked/i.test(msg) ? 'לצלם נגמרה היתרה. מעתיקים את הפרומפט ומעלים תמונה' : msg);
    onToast('צולמה תמונה חדשה');
    reload();
  };

  return (
    <details className="source imgp" open={!article.image_url}>
      <summary className="mono">פרומפט להמחשה</summary>
      <p className="imgp__lead">
        {article.image_url ? 'הפרומפט שממנו צולמה התמונה.' : 'לכתבה עדיין אין תמונה.'} מעתיקים, מייצרים תמונה בכל מחולל, ומעלים אותה למסגרת.
      </p>
      <label className="imgp__label" htmlFor={`scene-${article.id}`}>הסצנה</label>
      <textarea id={`scene-${article.id}`} className="imgp__scene" dir="ltr" rows={6} value={scene} onChange={(e) => setScene(e.target.value)} placeholder="Documentary architectural photograph of..." />
      <p className="imgp__base" dir="ltr">+ {PHOTO_BASE} Landscape 16:9.</p>
      <div className="imgp__actions">
        <button type="button" className="link-btn link-btn--accent" onClick={copy}>העתקת הפרומפט המלא</button>
        <button type="button" className="link-btn" onClick={() => fileRef.current?.click()} disabled={!!busy}>
          {busy === 'upload' ? 'מעלה' : 'העלאת תמונה למסגרת'}
        </button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>
      <button type="button" className="btn btn--key imgp__shoot" onClick={reshoot} disabled={!!busy}>
        {busy === 'shoot' ? 'מצלם' : 'צילום מחדש בצלם המגזין'}
      </button>
    </details>
  );
}
