import type { MessagePart } from '../providers/types.ts';

const MAX_WIDTH = 768;

/**
 * Owns camera + optional screen-share streams and captures single JPEG frames
 * on demand (≤2 images per interview turn — no continuous streaming).
 */
export class FrameCapture {
  cameraStream: MediaStream | null = null;
  screenStream: MediaStream | null = null;
  private cameraVideo: HTMLVideoElement | null = null;
  private screenVideo: HTMLVideoElement | null = null;

  async initCamera(): Promise<void> {
    this.cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { width: 1280, height: 720, facingMode: 'user' },
      audio: false, // the STT engine owns the microphone
    });
    this.cameraVideo = this.attach(this.cameraStream);
  }

  async startScreenShare(onEnded?: () => void): Promise<void> {
    this.screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });
    this.screenVideo = this.attach(this.screenStream);
    const track = this.screenStream.getVideoTracks()[0];
    if (track) {
      track.onended = () => {
        this.stopScreenShare();
        onEnded?.();
      };
    }
  }

  stopScreenShare(): void {
    this.screenStream?.getTracks().forEach((t) => t.stop());
    this.screenStream = null;
    this.screenVideo = null;
  }

  private attach(stream: MediaStream): HTMLVideoElement {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    void video.play().catch(() => {});
    return video;
  }

  private grab(video: HTMLVideoElement | null): MessagePart | null {
    if (!video || video.readyState < 2 || !video.videoWidth) return null;
    const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const base64 = dataUrl.split(',')[1];
    if (!base64) return null;
    return { type: 'image', base64, mimeType: 'image/jpeg' };
  }

  /** Screen frame first (primary context when sharing), then camera. */
  async getFrames(): Promise<MessagePart[]> {
    const frames: MessagePart[] = [];
    const screen = this.grab(this.screenVideo);
    if (screen) frames.push(screen);
    const camera = this.grab(this.cameraVideo);
    if (camera) frames.push(camera);
    return frames;
  }

  dispose(): void {
    this.cameraStream?.getTracks().forEach((t) => t.stop());
    this.stopScreenShare();
    this.cameraStream = null;
    this.cameraVideo = null;
  }
}
