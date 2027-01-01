import { fillHandGaps, resampleFrames, roundClip, sampleClip, smoothFrames, trimClip } from '../clip/process';
import { validateClip, type Clip, type ClipSource, type Frame } from '../clip/types';
import { createStage, type Stage } from '../figure/stage';
import { createStickFigure } from '../figure/stick';
import type { Figure } from '../figure/types';
import { loadVrmFigure } from '../figure/vrm';
import { createTracker, type Tracker } from '../track/tracker';

const FPS = 30;
const MAX_RECORDING_MS = 6000;

interface Meta { id: string; source: ClipSource }

function cleanClip(raw: Frame[], meta: Meta): Clip {
  if (raw.length < 2) throw new Error('Nobody was found in the video. Show your head, arms and hips.');
  return { version: 1, ...meta, fps: FPS, frames: smoothFrames(resampleFrames(fillHandGaps(raw), FPS)) };
}

export function prepareClip(raw: Frame[], meta: Meta, trim?: { startMs: number; endMs: number }): Clip {
  const clip = cleanClip(raw, meta);
  return validateClip(roundClip(trim ? trimClip(clip, trim.startMs, trim.endMs) : clip));
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const once = (target: EventTarget, type: string) =>
  new Promise<void>(resolve => target.addEventListener(type, () => resolve(), { once: true }));

/** Chrome gives recordings an endless duration until it has been made to look for the end. */
async function findDuration(video: HTMLVideoElement): Promise<void> {
  if (video.duration !== Infinity) return;
  video.currentTime = 1e9;
  while (video.duration === Infinity) await once(video, 'durationchange');
  video.currentTime = 0;
  await once(video, 'seeked');
}

export function mountClipMaker(): void {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const id = el<HTMLInputElement>('id');
  const signer = el<HTMLInputElement>('signer');
  const consent = el<HTMLInputElement>('consent');
  const record = el<HTMLButtonElement>('record');
  const file = el<HTMLInputElement>('file');
  const save = el<HTMLButtonElement>('save');
  const video = el<HTMLVideoElement>('video');
  const count = el('count');
  const progress = el<HTMLProgressElement>('progress');
  const status = el('status');
  const scrub = el<HTMLInputElement>('scrub');
  const start = el<HTMLInputElement>('start');
  const end = el<HTMLInputElement>('end');
  const play = el<HTMLButtonElement>('play');

  let raw: Frame[] = [];
  let preview: Clip | null = null;
  let tracker: Promise<Tracker> | null = null;
  let warm = false;
  let busy = false;
  let stopRecording: (() => void) | null = null;

  const say = (text: string, bad = false) => {
    status.textContent = text;
    status.classList.toggle('bad', bad);
  };
  const refresh = () => {
    record.disabled = busy && !stopRecording;
    record.textContent = stopRecording ? 'Stop recording' : 'Record with camera';
    file.disabled = busy;
    for (const x of [scrub, start, end, play]) x.disabled = busy || !preview;
    save.disabled = busy || !preview || !id.value || !signer.value.trim() || !consent.checked;
  };

  // The sliders are in video time. Clip time starts at the first frame that had a person in it.
  const offset = () => raw[0]?.t ?? 0;
  const figures: Figure[] = [];
  const stages: Stage[] = [];
  const show = () => {
    if (!preview || busy) return;
    if (!video.paused && video.currentTime * 1000 >= +end.value) video.currentTime = +start.value / 1000;
    const ms = video.currentTime * 1000;
    if (!video.paused) scrub.value = String(ms);
    const frame = sampleClip(preview, ms - offset());
    for (const f of figures) f.applyFrame(frame);
  };
  const addFigure = (canvas: string, figure: Figure) => {
    const stage = createStage(el<HTMLCanvasElement>(canvas));
    stage.add(figure);
    figures.push(figure);
    stages.push(stage);
    return stage;
  };
  addFigure('stick', createStickFigure()).onTick(show);
  loadVrmFigure('/avatar/avatar.vrm').then(
    f => addFigure('avatar', f),
    (error: Error) => say(`The avatar did not load: ${error.message}`, true),
  );

  const run = async (work: () => Promise<void>) => {
    busy = true;
    refresh();
    try {
      await work();
    } catch (error) {
      say((error as Error).message, true);
    } finally {
      busy = false;
      stopRecording = null;
      progress.hidden = true;
      count.textContent = '';
      refresh();
    }
  };

  const useVideo = async (blob: Blob) => {
    preview = null;
    URL.revokeObjectURL(video.src);
    video.src = URL.createObjectURL(blob);
    await Promise.race([
      once(video, 'loadeddata'),
      once(video, 'error').then(() => { throw new Error('This video cannot be opened'); }),
    ]);
    await findDuration(video);
    say('Loading the tracker…');
    tracker ??= createTracker();
    const ready = await tracker.catch(error => {
      tracker = null;
      throw new Error(`The tracker did not load. Run "pnpm fetch-models" first. (${error.message ?? error})`);
    });
    say(warm
      ? 'Following the hands and body…'
      : 'Following the hands and body. The first video freezes this page for about half a minute.');
    await wait(50);
    progress.hidden = false;
    progress.value = 0;
    for (const stage of stages) stage.setRunning(false);
    try {
      raw = await ready.track(video, fraction => { progress.value = fraction; });
    } finally {
      for (const stage of stages) stage.setRunning(true);
    }
    warm = true;
    preview = cleanClip(raw, { id: 'PREVIEW', source: { kind: 'own-recording', signer: '', consent: false } });
    const length = video.duration * 1000;
    for (const slider of [scrub, start, end]) slider.max = String(length);
    start.value = scrub.value = '0';
    end.value = String(length);
    const hands = raw.filter(f => f.left || f.right).length;
    say(`Found ${raw.length} frames, ${hands} with hands. Trim the clip, compare the figures, then save.`);
    video.currentTime = 0;
    await video.play();
  };

  const recordVideo = async (): Promise<Blob> => {
    const stream = await navigator.mediaDevices
      .getUserMedia({ video: { width: 1280, height: 720, frameRate: 30 }, audio: false })
      .catch(() => { throw new Error('The camera is blocked or missing. Allow it in the browser settings.'); });
    try {
      preview = null;
      video.srcObject = stream;
      video.classList.add('live');
      await video.play();
      say('Stand back until your head, arms and hips are in view.');
      for (const n of [3, 2, 1]) {
        count.textContent = String(n);
        await wait(1000);
      }
      count.textContent = '';
      say('Recording: sign now.');
      const recorder = new MediaRecorder(stream);
      const parts: Blob[] = [];
      recorder.ondataavailable = e => parts.push(e.data);
      const stopped = once(recorder, 'stop');
      const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
      recorder.start();
      stopRecording = stop;
      refresh();
      const timer = setTimeout(stop, MAX_RECORDING_MS);
      await stopped;
      clearTimeout(timer);
      return new Blob(parts, { type: recorder.mimeType });
    } finally {
      stopRecording = null;
      refresh();
      for (const track of stream.getTracks()) track.stop();
      video.srcObject = null;
      video.classList.remove('live');
    }
  };

  record.onclick = () => {
    if (stopRecording) stopRecording();
    else void run(async () => useVideo(await recordVideo()));
  };
  file.onchange = () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (chosen) void run(() => useVideo(chosen));
  };
  play.onclick = () => { if (video.paused) void video.play(); else video.pause(); };
  scrub.oninput = () => { video.pause(); video.currentTime = +scrub.value / 1000; };
  start.oninput = () => { start.value = String(Math.min(+start.value, +end.value - 100)); video.currentTime = +start.value / 1000; };
  end.oninput = () => { end.value = String(Math.max(+end.value, +start.value + 100)); video.pause(); video.currentTime = +end.value / 1000; };
  video.onended = () => { if (preview && !busy) { video.currentTime = +start.value / 1000; void video.play(); } };
  id.oninput = () => { id.value = id.value.toUpperCase().replace(/[^A-Z0-9-]+/g, '-'); refresh(); };
  signer.oninput = refresh;
  consent.onchange = refresh;
  save.onclick = () => void run(async () => {
    const clip = prepareClip(
      raw,
      { id: id.value, source: { kind: 'own-recording', signer: signer.value.trim(), consent: consent.checked } },
      { startMs: +start.value - offset(), endMs: +end.value - offset() },
    );
    const send = (query = '') => fetch(`/__save-clip${query}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(clip),
    });
    let res = await send();
    if (res.status === 409) {
      if (!confirm(`There is already a clip for ${clip.id}. Replace it?`)) return say('Not saved.');
      res = await send('?replace=1');
    }
    const reply = await res.json().catch(() => ({ error: 'Saving only works with "pnpm dev"' }));
    if (!res.ok) throw new Error(reply.error);
    id.value = '';
    say(`Saved ${clip.id}. Type the next sign's name and record again.`);
  });
  refresh();
}
