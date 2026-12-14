import GUI from 'lil-gui';
import { SHADOW_FACTOR_RANGE, THETA_E_FRAC_RANGE } from './physics';
import type { AppState } from './state';

/** Debug controls, collapsed by default. */
export function createGui(state: AppState): GUI {
  const p = state.params;
  const gui = new GUI({ title: 'Debug' });

  const lens = gui.addFolder('Lens');
  lens.add(p, 'thetaEFrac', ...THETA_E_FRAC_RANGE, 0.005).name('θ_E (× short side)');
  lens.add(p, 'shadowFactor', ...SHADOW_FACTOR_RANGE, 0.01).name('shadow (× θ_E)');

  const hand = gui.addFolder('Hand tracking');
  hand.add(p, 'pinchMass').name('pinch sets θ_E');
  hand.add(p, 'smoothing', 0.02, 1, 0.01).name('smoothing α');
  hand.add(p, 'noHand', { 'return to centre': 'centre', 'hold last': 'hold' }).name('no hand');
  hand.add(p, 'detectEveryOther').name('detect every 2nd frame');
  hand.add(p, 'showLandmarks').name('show landmarks');

  gui.close();
  return gui;
}
