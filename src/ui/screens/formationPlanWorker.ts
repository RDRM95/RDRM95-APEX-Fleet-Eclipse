import { previewStations, type PlanRequest } from './formationPlan';

// Only needed while the order board is visible for a large fleet.
self.onmessage = (event: MessageEvent<PlanRequest>) => {
  self.postMessage(previewStations(event.data));
};
