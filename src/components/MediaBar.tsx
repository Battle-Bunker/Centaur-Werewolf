/**
 * The video call's controls, over the top-left corner of the table (a row of their own on a phone, where every corner holds a seat): join (the one moment the browser asks for the camera and
 * microphone), then microphone, camera, devices and leave. Every button is a registry command, so the palette and the
 * keyboard do the same things. Drawn only when the server has video set up; without it the table is exactly as before.
 */
import { useEffect, useRef, useState } from "react";
import { COMMAND } from "../../shared/commands";
import { cameraProblemText } from "../../shared/media";
import { useMedia } from "../app/media";
import { canChooseOutput } from "../app/mediaSession";
import { useApp } from "../app/store";
import { IconCamera, IconCameraOff, IconHangUp, IconGear, IconMic, IconMicOff, IconX } from "./icons";

export function MediaBar() {
  const { view, exec } = useApp();
  const { session, state } = useMedia();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("pointerdown", away); addEventListener("keydown", esc);
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", esc); };
  }, [open]);
  if (!view?.media.configured || !view.me) return null;
  const policy = view.media.policy;

  if (state.status !== "joined") {
    return (
      <div className="media-anchor"><div className="media-bar" ref={box}>
        <button type="button" className={`btn btn-plain media-join${state.status === "joining" ? " is-busy" : ""}`} disabled={state.status === "joining"} title={COMMAND["media.join"].tooltip} data-command="media.join" onClick={() => void exec("media.join")}>
          <IconCamera /><span>{state.status === "joining" ? "Joining…" : "Join with video"}</span>
        </button>
      </div></div>
    );
  }
  const micOn = state.mic && policy.audio, camOn = state.cam && policy.video;
  const micTitle = !policy.audio ? policy.note || "Microphones are closed right now." : state.mic ? "Mute your microphone (M)" : "Unmute your microphone (M)";
  const camTitle = !policy.video ? policy.note || "Cameras are closed right now." : state.cam ? "Turn your camera off (V)" : "Turn your camera on (V)";
  return (
    <div className="media-anchor"><div className="media-bar is-joined" ref={box} role="group" aria-label="Video call">
      <button type="button" className={`media-btn${micOn ? "" : " is-off"}`} aria-pressed={state.mic} aria-label={micTitle} title={micTitle} disabled={!policy.audio} data-command="ui.toggleMic" onClick={() => void exec("ui.toggleMic")}>{micOn ? <IconMic /> : <IconMicOff />}</button>
      <button type="button" className={`media-btn${camOn ? "" : " is-off"}`} aria-pressed={state.cam} aria-label={camTitle} title={camTitle} disabled={!policy.video} data-command="ui.toggleCamera" onClick={() => void exec("ui.toggleCamera")}>{camOn ? <IconCamera /> : <IconCameraOff />}</button>
      {/* Settings is the one button here that opens a menu: a cog (read as "settings" everywhere), lit while the menu is open. */}
      <button type="button" className={`media-btn media-settings${open ? " is-open" : ""}`} aria-haspopup="dialog" aria-expanded={open} aria-label="Choose microphone, camera and speaker" title="Call settings: microphone, camera and speaker" onClick={() => { setOpen(o => !o); void session.refreshDevices(); }}><IconGear size={20} /></button>
      <button type="button" className="media-btn media-leave" aria-label={COMMAND["ui.leaveMedia"].title} title={COMMAND["ui.leaveMedia"].tooltip} data-command="ui.leaveMedia" onClick={() => void exec("ui.leaveMedia")}><IconHangUp /></button>
      {policy.note && <span className="media-note" role="status">{policy.note}</span>}
      {state.camProblem && policy.video && (
        <div className="media-problem" role="status" data-problem={state.camProblem}>
          <span>{cameraProblemText(state.camProblem, micOn).short}{micOn ? " You are on microphone only." : ""}</span>
          <button type="button" className="btn btn-plain media-retry" title={COMMAND["ui.retryCamera"].tooltip} data-command="ui.retryCamera" onClick={() => void exec("ui.retryCamera")}><IconCamera size={16} /> Try camera again</button>
        </div>
      )}
      {open && (
        <div className="media-devices" role="dialog" aria-label="Microphone, camera and speaker">
          <div className="media-devices-head"><IconGear size={16} /><span>Call settings</span><button type="button" className="media-devices-close" aria-label="Close call settings" title="Close (Esc)" onClick={() => setOpen(false)}><IconX size={16} /></button></div>
          <label>Microphone
            <select className="input" value={state.micId} onChange={e => void session.setDevice("mic", e.target.value)}>
              {!state.mics.some(d => d.id === state.micId) && <option value={state.micId}>Default microphone</option>}
              {state.mics.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </label>
          <label>Camera
            <select className="input" value={state.camId} onChange={e => void session.setDevice("cam", e.target.value)}>
              {!state.cams.some(d => d.id === state.camId) && <option value={state.camId}>Default camera</option>}
              {state.cams.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </label>
          {/* Where the table's voices play. Browsers that cannot choose (Safari, iOS) play through the system's choice. */}
          {canChooseOutput() && (
            <label>Speaker
              <select className="input" value={state.outs.some(d => d.id === state.outId) ? state.outId : ""} onChange={e => void session.setOutput(e.target.value)}>
                <option value="">Default speaker</option>
                {state.outs.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
    </div></div>
  );
}
