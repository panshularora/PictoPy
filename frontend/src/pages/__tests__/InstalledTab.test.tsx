import { render, screen, within } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { InstalledTab } from '../ModelManager/InstalledTab';
import { deleteModel } from '@/api/api-functions';
import type { ModelStatusResponse } from '@/types/models';

const mockUpdateYoloModelSize = jest.fn();

jest.mock('@/api/api-functions', () => ({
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
    updateYoloModelSize: mockUpdateYoloModelSize,
  }),
}));

const mockStatusData: ModelStatusResponse = {
  success: true,
  data: {
    yolo11n: {
      feature: 'object_detection',
      tier: 'nano',
      installed: true,
      size_mb: 10,
    },
    scrfd_500m: {
      feature: 'face_detection',
      tier: 'nano',
      installed: true,
      size_mb: 10,
    },
    yolo11s: {
      feature: 'object_detection',
      tier: 'small',
      installed: true,
      size_mb: 36,
    },
    scrfd_2_5g: {
      feature: 'face_detection',
      tier: 'small',
      installed: true,
      size_mb: 36,
    },
    siglip2_base_vision: {
      feature: 'semantic_vision',
      tier: 'required',
      installed: true,
      size_mb: 500,
    },
    siglip2_base_text: {
      feature: 'semantic_text',
      tier: 'required',
      installed: true,
      size_mb: 500,
    },
    siglip2_base_tokenizer: {
      feature: 'semantic_text',
      tier: 'required',
      installed: true,
      size_mb: 500,
    },
  },
};

describe('InstalledTab', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (deleteModel as jest.Mock).mockResolvedValue({ success: true });
  });

  test('disables uninstall on the active tier and labels active status clearly', () => {
    render(
      <InstalledTab
        statusData={mockStatusData}
        isLoading={false}
        isError={false}
      />,
    );

    const activeBtn = screen.getByRole('button', { name: 'Active' });
    expect(activeBtn).toBeDisabled();

    const setActiveBtn = screen.getByRole('button', { name: 'Set active' });
    expect(setActiveBtn).toBeEnabled();

    const nanoTrash = screen.getByRole('button', { name: 'Uninstall Nano' });
    expect(nanoTrash).toBeDisabled();
    expect(nanoTrash).toHaveAttribute(
      'title',
      'Active tier cannot be uninstalled',
    );

    const smallTrash = screen.getByRole('button', { name: 'Uninstall Small' });
    expect(smallTrash).toBeEnabled();

    const semanticTrash = screen.getByRole('button', {
      name: 'Uninstall Semantic Search',
    });
    expect(semanticTrash).toBeEnabled();
  });

  test('allows uninstalling non-active tier after confirmation', async () => {
    const user = userEvent.setup();
    render(
      <InstalledTab
        statusData={mockStatusData}
        isLoading={false}
        isError={false}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Uninstall Small' }));

    const dialog = screen.getByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: /uninstall/i }),
    );

    expect(deleteModel).toHaveBeenCalledWith('yolo11s');
    expect(deleteModel).toHaveBeenCalledWith('scrfd_2_5g');
  });
});
