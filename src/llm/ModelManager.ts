/**
 * AVA — Model Manager Store
 *
 * Manages model status, storage pre-flight checks, and download lifecycle
 * via the native AVAModelDownloadModule bridge.
 */

import { NativeModules, NativeEventEmitter, Platform } from "react-native";
import { create } from "zustand";
import {
  AVAILABLE_MODELS,
  ModelMetadata,
  getDefaultModel,
} from "./ModelCatalog";

const { AVAModelDownloadModule } = NativeModules;

export interface DownloadProgress {
  bytesDownloaded: number;
  totalBytes: number;
  percent: number;
  speedMBs: number;
  status: "idle" | "running" | "successful" | "failed" | "cancelled" | "paused";
}

export interface StorageInfo {
  availableBytes: number;
  totalBytes: number;
  isSufficient: boolean;
}

interface ModelState {
  activeModel: ModelMetadata;
  isDownloaded: boolean;
  isDownloading: boolean;
  localFilePath: string | null;
  fileSizeBytes: number;
  progress: DownloadProgress;
  storageInfo: StorageInfo | null;
  error: string | null;

  // Actions
  setActiveModel: (model: ModelMetadata) => void;
  checkStatus: () => Promise<boolean>;
  checkStorage: () => Promise<StorageInfo | null>;
  startDownload: () => Promise<void>;
  cancelDownload: () => Promise<void>;
  deleteModel: () => Promise<void>;
}

export const useModelStore = create<ModelState>((set, get) => ({
  activeModel: getDefaultModel(),
  isDownloaded: false,
  isDownloading: false,
  localFilePath: null,
  fileSizeBytes: 0,
  progress: {
    bytesDownloaded: 0,
    totalBytes: 0,
    percent: 0,
    speedMBs: 0,
    status: "idle",
  },
  storageInfo: null,
  error: null,

  setActiveModel: (model: ModelMetadata) => {
    set({ activeModel: model, error: null });
    get().checkStatus();
  },

  checkStatus: async () => {
    if (Platform.OS !== "android" || !AVAModelDownloadModule) {
      return false;
    }
    try {
      const { activeModel } = get();
      const res = await AVAModelDownloadModule.checkModelStatus(activeModel.fileName);
      set({
        isDownloaded: !!res.exists,
        localFilePath: res.exists ? res.filePath : null,
        fileSizeBytes: res.sizeBytes || 0,
        isDownloading: false,
      });
      return !!res.exists;
    } catch (e: any) {
      console.warn("[ModelManager] checkStatus error:", e);
      return false;
    }
  },

  checkStorage: async () => {
    if (Platform.OS !== "android" || !AVAModelDownloadModule) {
      return null;
    }
    try {
      const res: StorageInfo = await AVAModelDownloadModule.getAvailableStorage();
      set({ storageInfo: res });
      return res;
    } catch (e: any) {
      console.warn("[ModelManager] checkStorage error:", e);
      return null;
    }
  },

  startDownload: async () => {
    if (Platform.OS !== "android" || !AVAModelDownloadModule) {
      set({ error: "Model download is only supported on Android native" });
      return;
    }
    const { activeModel } = get();
    try {
      set({
        isDownloading: true,
        error: null,
        progress: {
          bytesDownloaded: 0,
          totalBytes: activeModel.fileSizeBytes,
          percent: 0,
          speedMBs: 0,
          status: "running",
        },
      });

      const res = await AVAModelDownloadModule.startDownload(
        activeModel.downloadUrl,
        activeModel.fileName,
        activeModel.name
      );

      set({ localFilePath: res.filePath });
    } catch (e: any) {
      set({
        isDownloading: false,
        error: e.message || "Download failed to initiate",
        progress: { ...get().progress, status: "failed" },
      });
    }
  },

  cancelDownload: async () => {
    if (!AVAModelDownloadModule) return;
    try {
      await AVAModelDownloadModule.cancelDownload();
      set({
        isDownloading: false,
        progress: { ...get().progress, status: "cancelled", speedMBs: 0 },
      });
    } catch (e: any) {
      console.warn("[ModelManager] cancelDownload error:", e);
    }
  },

  deleteModel: async () => {
    const { activeModel } = get();
    if (!AVAModelDownloadModule) return;
    try {
      await AVAModelDownloadModule.deleteModel(activeModel.fileName);
      set({
        isDownloaded: false,
        localFilePath: null,
        fileSizeBytes: 0,
        progress: { bytesDownloaded: 0, totalBytes: 0, percent: 0, speedMBs: 0, status: "idle" },
      });
    } catch (e: any) {
      console.warn("[ModelManager] deleteModel error:", e);
    }
  },
}));

// Wire native download progress event listener
if (Platform.OS === "android" && AVAModelDownloadModule) {
  const eventEmitter = new NativeEventEmitter(AVAModelDownloadModule);
  eventEmitter.addListener("AVA_MODEL_DOWNLOAD_PROGRESS", (event) => {
    const status = event.status as DownloadProgress["status"];
    const isSuccess = status === "successful";
    const isFail = status === "failed" || status === "cancelled";

    useModelStore.setState((state) => ({
      isDownloading: !isSuccess && !isFail,
      isDownloaded: isSuccess ? true : state.isDownloaded,
      localFilePath: isSuccess && event.filePath ? event.filePath : state.localFilePath,
      fileSizeBytes: isSuccess ? event.totalBytes : state.fileSizeBytes,
      progress: {
        bytesDownloaded: event.bytesDownloaded || 0,
        totalBytes: event.totalBytes || 0,
        percent: event.percent || 0,
        speedMBs: event.speedMBs || 0,
        status: status || "running",
      },
      error: isFail && status === "failed" ? (event.error || "Download failed. Please check connection.") : state.error,
    }));
  });
}
