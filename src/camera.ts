import type { AppState, Facing } from './state';

type CameraErrorKind = 'insecure' | 'unsupported' | 'denied' | 'not-found' | 'in-use' | 'unknown';

const MESSAGES: Record<CameraErrorKind, string> = {
  insecure:
    'Camera access needs a secure connection. Open this page over https:// (or on localhost).',
  unsupported: 'This browser does not support camera access (getUserMedia).',
  denied:
    "Camera permission was denied. Allow camera access in your browser's site settings, then try again.",
  'not-found': 'No camera was found on this device.',
  'in-use':
    'The camera could not be started. It may be in use by another app; close it and try again.',
  unknown: 'Could not start the camera.',
};

class CameraError extends Error {
  constructor(readonly kind: CameraErrorKind) {
    super(MESSAGES[kind]);
  }
}

function classify(err: unknown): CameraError {
  const name = err instanceof DOMException ? err.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return new CameraError('denied');
    case 'NotFoundError':
    case 'OverconstrainedError':
      return new CameraError('not-found');
    case 'NotReadableError':
    case 'AbortError':
      return new CameraError('in-use');
    default:
      return new CameraError('unknown');
  }
}

function stopCamera(video: HTMLVideoElement, state: AppState): void {
  const stream = video.srcObject;
  if (stream instanceof MediaStream) stream.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  state.camera.running = false;
}

/** Opens the requested camera at ~1280x720 and plays it into `video`. */
async function startCamera(
  video: HTMLVideoElement,
  state: AppState,
  facing: Facing,
): Promise<void> {
  if (!window.isSecureContext) throw new CameraError('insecure');
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported');

  // Release the old stream first: iOS refuses to open a second camera concurrently.
  stopCamera(video, state);

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (err) {
    throw classify(err);
  }

  video.srcObject = stream;
  await video.play();

  const track = stream.getVideoTracks()[0];
  // Laptop webcams usually don't report facingMode; they face the user.
  const reported = track?.getSettings().facingMode;
  const actual: Facing = reported === 'environment' || reported === 'user' ? reported : facing;
  state.camera.facing = actual;
  state.camera.mirror = actual === 'user';
  state.camera.running = true;

  const devices = await navigator.mediaDevices.enumerateDevices();
  state.camera.canSwitch = devices.filter((d) => d.kind === 'videoinput').length > 1;

  track?.addEventListener('ended', () => {
    state.camera.running = false;
    document.dispatchEvent(new CustomEvent('camera-ended'));
  });
  document.dispatchEvent(new CustomEvent('camera-started'));
}

function element<T extends HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`${selector} element missing`);
  return el;
}

/**
 * Wires the Start button, the front/back toggle and the error message.
 * iOS only starts the camera from a user gesture, hence the Start button.
 */
export function setupCamera(state: AppState): HTMLVideoElement {
  const video = element<HTMLVideoElement>('#video');
  // iOS needs these for inline, silent autoplay; the attributes are also in index.html.
  video.playsInline = true;
  video.muted = true;
  video.autoplay = true;

  const overlay = element<HTMLDivElement>('#overlay');
  const startBtn = element<HTMLButtonElement>('#start');
  const errorBox = element<HTMLParagraphElement>('#error');
  const toolbar = element<HTMLDivElement>('#toolbar');
  const flipBtn = element<HTMLButtonElement>('#flip');

  function showError(err: unknown): void {
    errorBox.textContent = err instanceof CameraError ? err.message : MESSAGES.unknown;
    errorBox.hidden = false;
    overlay.hidden = false;
    toolbar.hidden = true;
    startBtn.disabled = false;
    startBtn.textContent = 'Try again';
  }

  async function open(facing: Facing): Promise<void> {
    startBtn.disabled = true;
    flipBtn.disabled = true;
    try {
      await startCamera(video, state, facing);
      errorBox.hidden = true;
      overlay.hidden = true;
      toolbar.hidden = false;
      flipBtn.hidden = !state.camera.canSwitch;
    } catch (err) {
      showError(err);
    } finally {
      flipBtn.disabled = false;
    }
  }

  startBtn.addEventListener('click', () => void open(state.camera.facing));
  flipBtn.addEventListener(
    'click',
    () => void open(state.camera.facing === 'user' ? 'environment' : 'user'),
  );
  document.addEventListener('camera-ended', () => showError(new CameraError('in-use')));

  return video;
}
