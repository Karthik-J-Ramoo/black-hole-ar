import GUI from 'lil-gui';
import { SHADOW_FACTOR_RANGE, THETA_E_FRAC_RANGE } from './physics';
import type { AppState } from './state';

/** Debug controls, collapsed by default. */
export function createGui(state: AppState): GUI {
  const p = state.params;
  const gui = new GUI({ title: 'Debug' });

  const lens = gui.addFolder('Lens');
  lens
    .add(p, 'mode', { 'weak field': 'weak', 'strong field (LUT)': 'strong' })
    .name('mode')
    .listen()
    // Strong field needs the deflection table; stay in weak field until it has loaded.
    .onChange(() => {
      if (!state.lut) p.mode = 'weak';
    });
  lens.add(p, 'thetaEFrac', ...THETA_E_FRAC_RANGE, 0.005).name('θ_E (× short side)');
  lens.add(p, 'shadowFactor', ...SHADOW_FACTOR_RANGE, 0.01).name('shadow (× θ_E)');
  lens.add(p, 'ringEmphasis').name('photon-ring emphasis');
  lens.add(p, 'ringStrength', 0, 1.5, 0.01).name('emphasis strength');
  lens.add(p, 'edgeMode', { 'mirror-wrap': 'wrap', 'edge fade': 'fade' }).name('off-frame rays');

  const hand = gui.addFolder('Hand tracking');
  hand.add(p, 'pinchMass').name('pinch sets θ_E');
  hand.add(p, 'smoothing', 0.02, 1, 0.01).name('smoothing α');
  hand.add(p, 'noHand', { 'return to centre': 'centre', 'hold last': 'hold' }).name('no hand');
  hand.add(p, 'detectEveryOther').name('detect every 2nd frame');
  hand.add(p, 'showLandmarks').name('show landmarks');

  const evaluation = gui.addFolder('Evaluation');
  evaluation.add(p, 'showHud').name('performance HUD');
  evaluation.add(p, 'evaluation').name('reference circles');

  gui.close();
  return gui;
}
