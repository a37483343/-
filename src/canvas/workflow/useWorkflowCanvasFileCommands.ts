import { useCallback, useRef, type ChangeEvent } from 'react';
import type { CanvasPoint } from '../../types';

interface UseWorkflowCanvasFileCommandsOptions {
  addImageFiles: (files: File[], position: CanvasPoint) => void | Promise<void>;
  importCanvasFile: (event: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  uploadPosition: CanvasPoint;
}

export function useWorkflowCanvasFileCommands({
  addImageFiles,
  importCanvasFile,
  uploadPosition,
}: UseWorkflowCanvasFileCommandsOptions) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasImportRef = useRef<HTMLInputElement | null>(null);

  const openImageFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const openCanvasImportPicker = useCallback(() => {
    canvasImportRef.current?.click();
  }, []);

  const handleImageFileChange = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length) {
      await addImageFiles(files, uploadPosition);
    }
    event.target.value = '';
  }, [addImageFiles, uploadPosition]);

  const handleCanvasImportChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    void importCanvasFile(event);
  }, [importCanvasFile]);

  return {
    fileInputRef,
    canvasImportRef,
    openImageFilePicker,
    openCanvasImportPicker,
    handleImageFileChange,
    handleCanvasImportChange,
  };
}
