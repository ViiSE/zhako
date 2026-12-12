import { invoke, isTauri } from "@tauri-apps/api/core";
import { load, type Store } from "@tauri-apps/plugin-store";
import { normalizeDisplayName } from "../rtc/name";
import { DEFAULT_NOISE_MODE, normalizeNoiseMode, type NoiseMode } from "../rtc/noise";
import { DEFAULT_PTT_SHORTCUT } from "../rtc/ptt-shortcut";

export type SettingsValues = {
  inputId: string;
  outputId: string;
  pttShortcut: string;
  lastCode: string;
  noiseMode: NoiseMode;
  displayName: string;
};

const DEFAULTS: SettingsValues = {
  inputId: "",
  outputId: "",
  pttShortcut: DEFAULT_PTT_SHORTCUT,
  lastCode: "",
  noiseMode: DEFAULT_NOISE_MODE,
  displayName: "",
};

const LOCAL_KEY = "zhako-settings-v1";

type SettingsPath = { path: string; portable: boolean };

class SettingsStore {
  values = $state<SettingsValues>({ ...DEFAULTS });
  ready = $state(false);
  path = $state("");
  portable = $state(false);
  error = $state<string | null>(null);

  private store: Store | null = null;
  private initPromise: Promise<void> | null = null;
  private saving: Promise<void> = Promise.resolve();

  init(): Promise<void> {
    if (this.ready) return Promise.resolve();
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.doInit().finally(() => {
      this.initPromise = null;
      this.ready = true;
    });
    return this.initPromise;
  }

  private normalizeValues(saved: Partial<SettingsValues> | null | undefined): SettingsValues {
    return {
      ...DEFAULTS,
      ...(saved ?? {}),
      noiseMode: normalizeNoiseMode(saved?.noiseMode),
      displayName: normalizeDisplayName(saved?.displayName),
    };
  }

  private async doInit(): Promise<void> {
    if (!isTauri()) {
      this.restoreLocal();
      return;
    }
    try {
      const info = await invoke<SettingsPath>("settings_path");
      this.path = info.path;
      this.portable = info.portable;
      const store = await load(info.path, { autoSave: 200 });
      this.store = store;
      const saved = await store.get<Partial<SettingsValues>>("settings");
      this.values = this.normalizeValues(saved);
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      console.error("[zhako] settings load failed", error);
      this.restoreLocal();
    }
  }

  private restoreLocal(): void {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<SettingsValues>;
      this.values = this.normalizeValues(saved);
    } catch {
      // A corrupt local blob should never block startup.
    }
  }

  async update(patch: Partial<SettingsValues>): Promise<void> {
    const next = { ...this.values, ...patch };
    next.displayName = normalizeDisplayName(next.displayName);
    if (
      next.inputId === this.values.inputId &&
      next.outputId === this.values.outputId &&
      next.pttShortcut === this.values.pttShortcut &&
      next.lastCode === this.values.lastCode &&
      next.noiseMode === this.values.noiseMode &&
      next.displayName === this.values.displayName
    ) {
      return;
    }
    this.values = next;
    await this.persist();
  }

  async reset(): Promise<void> {
    this.values = { ...DEFAULTS };
    await this.persist();
  }

  private persist(): Promise<void> {
    const snapshot = { ...this.values };
    this.saving = this.saving
      .then(async () => {
        if (this.store) {
          await this.store.set("settings", snapshot);
          await this.store.save();
        } else {
          localStorage.setItem(LOCAL_KEY, JSON.stringify(snapshot));
        }
      })
      .catch((error) => {
        this.error = error instanceof Error ? error.message : String(error);
        console.error("[zhako] settings save failed", error);
      });
    return this.saving;
  }
}

export const settings = new SettingsStore();
