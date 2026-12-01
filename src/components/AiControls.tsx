/**
 * The lobby's AI-player controls (convex/ai.ts): add an AI player, sit out to watch a table of them, the model tier
 * where the server plays them, and, for local play, connecting a runner on your own machine. Every button is a
 * registry command, so the palette and the server agree on when it can run and why not.
 */
import { useState } from "react";
import { useApp } from "../app/store";
import { CommandButton } from "./bits";
import { IconEye, IconKey, IconSpark } from "./icons";

export function AiControls() {
  const { view, ctx, exec } = useApp();
  const [key, setKey] = useState<string | null>(null);
  const v = view!;
  const ai = v.ai;
  return (
    <div className="ai-controls">
      <div className="row">
        <CommandButton id="room.addAI" variant="plain" icon={<IconSpark size={16} />} showReason={ctx.host && !ctx.aiDriver} />
        <CommandButton id="room.sitOut" args={{ out: !ctx.sittingOut }} variant="quiet" icon={<IconEye size={16} />}>{ctx.sittingOut ? "Take a seat again" : "Sit out and watch"}</CommandButton>
      </div>
      {ctx.host && ai.driver === "server" && (
        <label className="row ai-tier">
          <span className="quiet small">AI players' model</span>
          <select className="input" value={ai.tier} onChange={e => void exec("room.setAITier", { tier: e.target.value })} aria-label="AI players' model">
            <option value="strong">Strong (slower, sharper)</option>
            <option value="fast">Fast (cheaper, quicker)</option>
          </select>
        </label>
      )}
      {ctx.host && (
        <details className="ai-runner">
          <summary className="quiet small">Play the AI players from your own machine…</summary>
          <p className="quiet small">A runner on your machine answers this table's AI turns with your own Claude account: <code>npx tsx sim/ai-runner.ts serve --key &lt;key&gt;</code>. The key is shown once.</p>
          <button type="button" className="btn btn-plain" onClick={async () => { const r = (await exec("ai.connectRunner")) as { key: string } | null; if (r?.key) setKey(r.key); }}><IconKey size={16} /> {ai.driver === "external" ? "Make a new runner key" : "Connect an AI runner"}</button>
          {key && <input className="input" readOnly value={key} onFocus={e => e.currentTarget.select()} aria-label="Runner key" />}
        </details>
      )}
      {ctx.aiSeats > 0 && <p className="hint">AI players plan, talk and vote through the same rules as everyone, seeing only what their seat may see. They have no camera or microphone{ai.driver === "external" ? "; a runner must be connected for them to play" : ""}.</p>}
    </div>
  );
}
