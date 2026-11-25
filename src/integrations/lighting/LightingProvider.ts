/**
 * Extension point for a future lighting planner. Intentionally a stub: shots carry a nullable
 * `lightingSetupId` and the shot inspector shows a disabled "Lighting setup — coming soon" field.
 * Do not build lighting features against this yet (see CLAUDE.md non-goals).
 */
export interface LightingSetupSummary {
  id: string;
  name: string;
}

export interface LightingProvider {
  readonly available: boolean;
  getSetup(id: string): Promise<LightingSetupSummary | null>;
}

export const noopLightingProvider: LightingProvider = {
  available: false,
  async getSetup() {
    return null;
  },
};
