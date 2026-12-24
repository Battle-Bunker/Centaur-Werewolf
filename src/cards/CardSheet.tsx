/**
 * A contact sheet of every role card at every size tier, for checking the set by eye and for the design docs.
 * Development only: open the dev server at /#card-sheet (add &night for the night theme). Not in the production build.
 */
import { ROLES } from "../../shared/roles";
import { CardBackFace, CardFace, thumbSrc } from "./RoleArt";

const TEAM_ORDER = ["centaur", "werewolf", "pyre", "loner"];
const sorted = [...ROLES].sort((a, b) => TEAM_ORDER.indexOf(a.team) - TEAM_ORDER.indexOf(b.team));

const TWIN_ROWS = [["sage", "moonsage", "hollowsage", "blinkered"], ["herder", "strayherder", "greyherder"], ["centaur", "duncentaur", "palefoal"], ["rustler", "duskrustler"], ["herald", "paleherald"], ["spooker", "drover"], ["outrider", "strayoutrider"]];
const COMPARE = ["sage", "werewolf", "phoenix", "lure"];

export function CardSheet() {
  return (
    <main className="card-sheet">
      <h1>Role cards</h1>
      <section><h2>Shadow twins beside their originals</h2><div className="sheet-row">{TWIN_ROWS.map((row, i) => <div key={i} className="sheet-group">{row.map(id => <CardFace key={id} role={id} width={150} />)}</div>)}</div></section>
      <section><h2>Comparison: flat colour · gradient in the art (chosen) · gradient through the whole card</h2><div className="sheet-row">{(["cmp-flat", "cmp-art", "cmp-whole"] as const).map(v => <div key={v} className={`sheet-group ${v}`}>{COMPARE.map(id => <CardFace key={id} role={id} width={120} />)}</div>)}</div></section>
      <section><h2>Full (180 px wide)</h2><div className="sheet-row">{sorted.map(r => <CardFace key={r.id} role={r.id} width={180} />)}<CardBackFace width={180} /></div></section>
      <section><h2>Compact (96 px wide)</h2><div className="sheet-row">{sorted.map(r => <CardFace key={r.id} role={r.id} width={96} />)}<CardBackFace width={96} /></div></section>
      <section><h2>Thumbnails (48, 32 and 20 px)</h2><div className="sheet-row sheet-thumbs">{sorted.map(r => (
        <figure key={r.id}><img src={thumbSrc(r.id)} width={48} height={48} alt="" /><img src={thumbSrc(r.id)} width={32} height={32} alt="" /><img src={thumbSrc(r.id)} width={20} height={20} alt="" /><figcaption>{r.name}</figcaption></figure>
      ))}<figure><img src={thumbSrc(null)} width={48} height={48} alt="" /><img src={thumbSrc(null)} width={32} height={32} alt="" /><img src={thumbSrc(null)} width={20} height={20} alt="" /><figcaption>Back</figcaption></figure></div></section>
    </main>
  );
}
