import React from 'react';
import { act, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { AvailableTab } from '../ModelManager/AvailableTab';
import { ModelManager } from '../ModelManager/ModelManager';
import {
  fetchHardwareInfo,
  fetchModelStatus,
  setupModelTier,
} from '@/api/api-functions';
import { useModelDownloadProgress } from '@/hooks/useModelDownloadProgress';
import type { ModelStatusResponse } from '@/types/models';

jest.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: jest.fn().mockResolvedValue(jest.fn()),
    destroy: jest.fn(),
  }),
}));

jest.mock('@tauri-apps/api/event', () => ({
  emit: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@tauri-apps/api/app', () => ({
  getVersion: jest.fn().mockResolvedValue('1.3.0-beta'),
}));

jest.mock('@/api/api-functions', () => ({
  fetchHardwareInfo: jest.fn(),
  fetchModelStatus: jest.fn(),
  setupModelTier: jest.fn(),
  deleteModel: jest.fn(),
}));

jest.mock('@/hooks/useUserPreferences', () => ({
  useUserPreferences: () => ({
    preferences: {
      YOLO_model_size: 'nano',
      GPU_Acceleration: false,
      Video_Frame_Interval: 5,
      Video_Face_Detection: false,
      Metadata_Export: false,
    },
    updateYoloModelSize: jest.fn(),
  }),
}));

jest.mock('@/hooks/useModelDownloadProgress', () => ({
  useModelDownloadProgress: jest.fn(),
}));

const mockProgress = useModelDownloadProgress as jest.Mock;

const makeStatus = (semanticInstalled = false): ModelStatusResponse => ({
  success: true,
  data: {
    yolo11n: {
      feature: 'object_detection',
      tier: 'nano',
      installed: false,
      size_mb: 10,
    },
    scrfd_500m: {
      feature: 'face_detection',
      tier: 'nano',
      installed: false,
      size_mb: 10,
    },
    siglip2_base_vision: {
      feature: 'semantic_vision',
      tier: 'required',
      installed: semanticInstalled,
      size_mb: 500,
    },
    siglip2_base_text: {
      feature: 'semantic_text',
      tier: 'required',
      installed: semanticInstalled,
      size_mb: 500,
    },
    siglip2_base_tokenizer: {
      feature: 'semantic_text',
      tier: 'required',
      installed: semanticInstalled,
      size_mb: 500,
    },
  },
});

const defaultProgress = {
  status: 'idle' as const,
  percent: 0,
  currentModelPercent: 0,
  downloaded: 0,
  total: 0,
  modelKey: '',
  modelIndex: 0,
  totalModels: 0,
  errorMsg: '',
};

const Harness: React.FC<{ statusData: ModelStatusResponse }> = ({
  statusData,
}) => {
  const [downloadingTiers, setDownloadingTiers] = React.useState<
    Map<string, string>
  >(new Map());
  const [installedJustNow, setInstalledJustNow] = React.useState<Set<string>>(
    new Set(),
  );

  return (
    <>
      <div data-testid="downloading-keys">
        {Array.from(downloadingTiers.keys()).join(',')}
      </div>
      <AvailableTab
        statusData={statusData}
        isLoading={false}
        isError={false}
        downloadingTiers={downloadingTiers}
        setDownloadingTiers={setDownloadingTiers}
        installedJustNow={installedJustNow}
        setInstalledJustNow={setInstalledJustNow}
      />
    </>
  );
};

describe('AvailableTab and ModelManager download lifecycle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (fetchHardwareInfo as jest.Mock).mockResolvedValue({
      success: true,
      data: {
        ram_gb: 16,
        gpu_detected: false,
        gpu_names: [],
        apple_silicon: null,
        available_providers: ['CPUExecutionProvider'],
        recommended_tier: 'nano',
      },
    });
    mockProgress.mockReturnValue(defaultProgress);
  });

  test('recovers from SSE download error, shows alert, and allows retry', async () => {
    const user = userEvent.setup();
    (setupModelTier as jest.Mock).mockResolvedValue({ task_id: 'task-nano' });

    let simulateError = false;
    mockProgress.mockImplementation((taskId: string | null) => {
      if (taskId === 'task-nano' && simulateError) {
        return {
          ...defaultProgress,
          status: 'error',
          errorMsg: 'Connection lost during download. Please try again.',
        };
      }
      if (taskId === 'task-nano') {
        return {
          ...defaultProgress,
          status: 'downloading',
          percent: 35,
          modelKey: 'yolo11n',
        };
      }
      return defaultProgress;
    });

    const { store, rerender } = render(<Harness statusData={makeStatus()} />);

    const installButtons = screen.getAllByRole('button', {
      name: /install/i,
    });
    await user.click(installButtons[0]);

    expect(screen.getByTestId('downloading-keys')).toHaveTextContent('nano');
    expect(screen.getByRole('button', { name: /installing/i })).toBeDisabled();

    simulateError = true;
    rerender(<Harness statusData={makeStatus()} />);

    await waitFor(() => {
      expect(screen.getByTestId('downloading-keys')).toBeEmptyDOMElement();
    });

    expect(store.getState().globalAlert).toEqual({
      isOpen: true,
      title: 'Install Failed',
      message: 'Connection lost during download. Please try again.',
    });

    const refreshedInstallButtons = screen.getAllByRole('button', {
      name: /install/i,
    });
    expect(refreshedInstallButtons[0]).toBeEnabled();
  });

  test('clears semantic tier from downloadingTiers when complete', async () => {
    const user = userEvent.setup();
    (setupModelTier as jest.Mock).mockResolvedValue({
      task_id: 'task-semantic',
    });

    let simulateComplete = false;
    mockProgress.mockImplementation((taskId: string | null) => {
      if (taskId === 'task-semantic' && simulateComplete) {
        return {
          ...defaultProgress,
          status: 'complete',
          percent: 100,
        };
      }
      if (taskId === 'task-semantic') {
        return {
          ...defaultProgress,
          status: 'downloading',
          percent: 50,
          modelKey: 'siglip2_base_vision',
        };
      }
      return defaultProgress;
    });

    const { rerender } = render(<Harness statusData={makeStatus()} />);

    const installButtons = screen.getAllByRole('button', {
      name: /install/i,
    });
    await user.click(installButtons[1]);

    expect(screen.getByTestId('downloading-keys')).toHaveTextContent(
      'semantic',
    );

    simulateComplete = true;
    rerender(<Harness statusData={makeStatus()} />);

    await waitFor(() => {
      expect(screen.getByTestId('downloading-keys')).toBeEmptyDOMElement();
    });
    expect(screen.getByRole('button', { name: /installed/i })).toBeDisabled();
  });

  test('ModelManager clears semantic download via status polling when all semantic keys are installed', async () => {
    jest.useFakeTimers();
    try {
      const user = userEvent.setup({
        advanceTimers: jest.advanceTimersByTime,
      });
      let status = makeStatus(false);
      (fetchModelStatus as jest.Mock).mockImplementation(async () => status);
      (setupModelTier as jest.Mock).mockResolvedValue({
        task_id: 'task-semantic',
      });
      mockProgress.mockImplementation((taskId: string | null) =>
        taskId === 'task-semantic'
          ? { ...defaultProgress, status: 'downloading', percent: 90 }
          : defaultProgress,
      );

      render(<ModelManager />);

      await user.click(
        await screen.findByRole('button', { name: 'Available' }),
      );
      const installButtons = await screen.findAllByRole('button', {
        name: 'Install',
      });
      await user.click(installButtons[1]);

      expect(
        screen.getByRole('button', { name: /installing/i }),
      ).toBeDisabled();

      status = makeStatus(true);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(3100);
      });

      expect(screen.getByText('Download complete')).toBeInTheDocument();

      const callsAfterCompletion = (fetchModelStatus as jest.Mock).mock.calls
        .length;
      await act(async () => {
        await jest.advanceTimersByTimeAsync(6500);
      });
      expect(fetchModelStatus).toHaveBeenCalledTimes(callsAfterCompletion);
    } finally {
      jest.useRealTimers();
    }
  });
});
