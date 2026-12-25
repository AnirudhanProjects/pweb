import { useRef, useState } from 'react';
import { PhotoProblem, preparePhoto } from '../lib/photo.ts';
import { Button } from './controls.tsx';
import type { IconName } from './Icon.tsx';

interface PhotoButtonProps {
  children: string;
  look?: 'primary' | 'secondary' | 'quiet';
  icon?: IconName;
  wide?: boolean;
  /** Opens the camera straight away on a phone. Without it the person picks a photo they already have. */
  camera?: boolean;
  busy?: boolean;
  /** The photo, upright, resized, with its location removed. */
  onPhoto(photo: Blob): void;
  onProblem(code: PhotoProblem['code']): void;
}

export function PhotoButton({ children, look, icon = 'camera', wide, camera = false, busy = false, onPhoto, onProblem }: PhotoButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);

  const take = async (file: File | undefined) => {
    if (!file) return;
    setPreparing(true);
    try {
      onPhoto(await preparePhoto(file));
    } catch (error) {
      onProblem(error instanceof PhotoProblem ? error.code : 'not_a_picture');
    } finally {
      setPreparing(false);
    }
  };

  return (
    <>
      <Button look={look} icon={icon} wide={wide} busy={busy || preparing} onClick={() => input.current?.click()}>
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture={camera ? 'environment' : undefined}
        hidden
        onChange={(event) => {
          void take(event.target.files?.[0]);
          event.target.value = ''; // so the same file can be chosen again after a problem
        }}
      />
    </>
  );
}
