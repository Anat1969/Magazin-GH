import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatDate, issueNumbers } from '../data';
import { supabase, TABLE } from '../supabase';
import Cover from './Cover';

const SHEET_PX = 793.7; // 210mm at 96dpi
const FS_MAX = 11;
const FS_MIN = 7;
const IMG_MAX = 88;
const IMG_MIN = 52;

function Field({ as: Tag = 'p', editing, value, onChange, className, onInput }) {
  if (!editing) return value ? <Tag className={className}>{value}</Tag> : null;
  return (
    <Tag
      className={`${className} is-editable`}
      contentEditable
      suppressContentEditableWarning
      onInput={onInput}
      onBlur={(e) => onChange(e.currentTarget.innerText.trim())}
    >
      {value}
    </Tag>
  );
}

// Shrinks type, then the picture, until the whole article sits on one A4 sheet.
function fitSheet(sheet) {
  if (!sheet) return null;
  const body = sheet.querySelector('.sheet__body');
  let fs = FS_MAX;
  let img = IMG_MAX;
  const apply = () => {
    sheet.style.setProperty('--fs', `${fs}pt`);
    sheet.style.setProperty('--img', `${img}mm`);
  };
  apply();
  const over = () => body.scrollHeight > body.clientHeight + 1;
  while (over() && fs > 8.5) { fs -= 0.25; apply(); }
  while (over() && img > IMG_MIN) { img -= 6; apply(); }
  while (over() && fs > FS_MIN) { fs -= 0.25; apply(); }
  return { fs, img, fits: !over() };
}

function Sheet({ article, num, page, total, onToast, reload }) {
  const ref = useRef(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [fit, setFit] = useState(null);
  const [busy, setBusy] = useState(false);
  const a = editing && draft ? draft : article;

  const refit = useCallback(() => setFit(fitSheet(ref.current)), []);
  useLayoutEffect(() => {
    refit();
  }, [a, editing, refit]);
  useEffect(() => {
    document.fonts?.ready.then(refit);
    const img = ref.current?.querySelector('img');
    img?.addEventListener('load', refit);
    return () => img?.removeEventListener('load', refit);
  }, [refit, article.image_url]);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setSection = (i, patch) => setDraft((d) => ({ ...d, sections: d.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  const save = async () => {
    setBusy(true);
    const { error } = await supabase
      .from(TABLE)
      .update({
        title: draft.title,
        subtitle: draft.subtitle,
        quote: draft.quote,
        sections: draft.sections,
        pragmatic_action: draft.pragmatic_action,
        updated_at: new Date().toISOString(),
      })
      .eq('id', article.id);
    setBusy(false);
    if (error) return onToast('השמירה נכשלה: ' + error.message);
    setEditing(false);
    onToast('הדף נשמר');
    reload();
  };

  const kicker = [article.root_id ? `חלק ${article.part_number || 1}` : `גיליון ${num}`, article.topic, formatDate(article.created_at)]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="sheet-slot">
      <section className="sheet" ref={ref} aria-label={`דף A4: ${article.title}`}>
        <header className="sheet__head">
          <span className="sheet__brand">המהות</span>
          <span className="sheet__kicker">{kicker}</span>
        </header>
        <figure className="sheet__fig">
          <Cover article={article} eager />
        </figure>
        <Field as="h1" className="sheet__title" editing={editing} value={a.title} onChange={(v) => set({ title: v })} onInput={refit} />
        <Field as="p" className="sheet__sub" editing={editing} value={a.subtitle} onChange={(v) => set({ subtitle: v })} onInput={refit} />
        <div className="sheet__body">
          <div className="sheet__cols">
            {article.root_id && article.bridge && <p className="sheet__bridge">{article.bridge}</p>}
            {(a.sections || []).map((s, i) => (
              <div key={i} className="sheet__chapter">
                <Field as="h2" className="sheet__h" editing={editing} value={s.heading} onChange={(v) => setSection(i, { heading: v })} onInput={refit} />
                <Field as="p" className={`sheet__p ${i === 0 ? 'has-drop' : ''}`} editing={editing} value={s.content} onChange={(v) => setSection(i, { content: v })} onInput={refit} />
              </div>
            ))}
          </div>
          <div className="sheet__end">
            <Field as="blockquote" className="sheet__quote" editing={editing} value={a.quote} onChange={(v) => set({ quote: v })} onInput={refit} />
            <div className="sheet__impact">
              <span>השפעה לעולם</span>
              <Field as="p" className="sheet__impact-text" editing={editing} value={a.pragmatic_action} onChange={(v) => set({ pragmatic_action: v })} onInput={refit} />
            </div>
          </div>
        </div>
        <footer className="sheet__foot">
          <span dir="ltr">magazin-gh.vercel.app/#/a/{article.id.slice(0, 8)}</span>
          <span>{page} / {total}</span>
        </footer>
      </section>

      <div className="sheet-under">
        <span className="mono muted">
          {fit ? (fit.fits ? `נכנס בדף אחד · גופן ${fit.fs}pt` : 'הטקסט ארוך מדף אחד. כדאי לקצר') : ''}
        </span>
        <span className="sheet-under__actions">
          {editing ? (
            <>
              <button type="button" className="link-btn link-btn--accent" onClick={save} disabled={busy}>שמירת הדף</button>
              <button type="button" className="link-btn" onClick={() => setEditing(false)} disabled={busy}>ביטול</button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setDraft({ ...article, sections: (article.sections || []).map((s) => ({ ...s })) });
                  setEditing(true);
                }}
              >
                עריכת הדף
              </button>
              <a className="link-btn" href={`#/a/${article.id}`}>לכתבה</a>
            </>
          )}
        </span>
      </div>
    </div>
  );
}

export default function A4Page({ id, articles, status, onToast, reload }) {
  const wrapRef = useRef(null);
  const [scale, setScale] = useState(1);
  const nums = useMemo(() => issueNumbers(articles), [articles]);

  const list = useMemo(() => {
    if (id) return articles.filter((a) => a.id === id);
    return articles
      .filter((a) => a.published !== false)
      .sort((x, y) => new Date(x.created_at) - new Date(y.created_at));
  }, [articles, id]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / SHEET_PX)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [status]);

  useEffect(() => {
    document.body.classList.add('is-a4');
    return () => document.body.classList.remove('is-a4');
  }, []);

  if (status === 'loading') return <div className="state">מסדר את הדפים</div>;
  if (!list.length) return <div className="state">אין כתבות להצגה. <a href="#/index">לכל הגיליונות</a></div>;

  const missing = list.filter((a) => !a.image_url).length;

  return (
    <div className="a4">
      <header className="a4-tools g12">
        <div className="a4-tools__text">
          <span className="mono kicker">{id ? 'דף A4' : 'המגזין בדפי A4'}</span>
          <h1 className="page-head__title">{id ? list[0].title : `${list.length} כתבות, כל אחת בדף אחד`}</h1>
          <p className="a4-tools__lead">
            כל כתבה מסודרת בדף A4 אחד: הגופן והתמונה מתכווננים עד שהכול נכנס. אפשר לערוך כל דף ישירות, והשינוי נשמר בכתבה.
          </p>
        </div>
        <div className="a4-tools__act">
          <button type="button" className="btn" onClick={() => window.print()}>
            {id ? 'הורדת הדף כ-PDF' : 'הורדת כל הכתבות כ-PDF'}
          </button>
          <p className="a4-tools__note">בחלון שנפתח בוחרים "שמירה כ-PDF", גודל A4 ושוליים "ללא".</p>
          {missing > 0 && (
            <p className="a4-tools__note">
              ל-{missing} {missing === 1 ? 'כתבה' : 'כתבות'} אין עדיין תמונה. בכתבה עצמה, בעמודת הצד, יש פרומפט להמחשה והעלאה למסגרת.
            </p>
          )}
          {id ? <a className="link-btn" href="#/a4">כל הכתבות בדפי A4</a> : <a className="link-btn" href="#/index">לגיליונות</a>}
        </div>
      </header>

      <div className="a4__sheets" ref={wrapRef} style={{ '--z': scale }}>
        {list.map((a, i) => (
          <Sheet key={a.id} article={a} num={nums[a.id]} page={i + 1} total={list.length} onToast={onToast} reload={reload} />
        ))}
      </div>
    </div>
  );
}
