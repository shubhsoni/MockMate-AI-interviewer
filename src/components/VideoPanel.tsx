import { useEffect, useRef } from 'react';
import { Monitor, X, EyeOff } from 'lucide-react';
import type { FrameCapture } from '../core/vision/frameCapture.ts';

interface Props {
  capture: FrameCapture;
  screenSharing: boolean;
  onToggleShare: () => void;
  visionSupported: boolean;
}

export default function VideoPanel({ capture, screenSharing, onToggleShare, visionSupported }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current && capture.cameraStream) {
      videoRef.current.srcObject = capture.cameraStream;
      void videoRef.current.play().catch(() => {});
    }
  }, [capture.cameraStream]);

  return (
    <div className="w-full lg:w-72 shrink-0 space-y-2">
      <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-900 aspect-video">
        <video ref={videoRef} muted playsInline className="w-full h-full object-cover -scale-x-100" />
        {!visionSupported && (
          <div className="absolute bottom-2 left-2 flex items-center gap-1 bg-black/70 text-slate-300 text-[10px] px-2 py-1 rounded-full">
            <EyeOff className="w-3 h-3" /> video not analyzed by this model
          </div>
        )}
      </div>
      <button
        onClick={onToggleShare}
        className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border transition ${
          screenSharing
            ? 'bg-blue-600 text-white border-blue-500'
            : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
        }`}
      >
        {screenSharing ? <X className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
        {screenSharing ? 'Stop sharing screen' : 'Share screen'}
      </button>
      {screenSharing && (
        <p className="text-[11px] text-slate-500 text-center">
          A screen frame is sent with each answer.
        </p>
      )}
    </div>
  );
}
