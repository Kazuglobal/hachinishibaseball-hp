import { Injectable, Inject, PLATFORM_ID, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type PushStatus =
  | 'loading'
  | 'unsupported'
  | 'ios-needs-install'
  | 'unconfigured'
  | 'disabled'
  | 'denied'
  | 'subscribed'
  | 'busy';

interface PushConfigResponse {
  enabled: boolean;
  publicKey: string | null;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function isIosDevice(): boolean {
  const ua = window.navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
}

function isStandaloneMode(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true
  );
}

@Injectable({
  providedIn: 'root',
})
export class PushNotificationService {
  private readonly isBrowser: boolean;
  private publicKey: string | null = null;
  private initialized = false;

  readonly status = signal<PushStatus>('loading');
  readonly feedback = signal<string | null>(null);

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  async init(): Promise<void> {
    if (!this.isBrowser || this.initialized) return;
    this.initialized = true;

    const hasSw = 'serviceWorker' in navigator;
    const hasNotification = 'Notification' in window;
    const hasPush = 'PushManager' in window;

    if (!hasSw || !hasNotification || !hasPush) {
      if (isIosDevice() && !isStandaloneMode()) {
        this.status.set('ios-needs-install');
        return;
      }
      this.status.set('unsupported');
      return;
    }

    if (Notification.permission === 'denied') {
      this.status.set('denied');
      return;
    }

    try {
      const res = await fetch('/api/push-config', { cache: 'no-store' });
      if (!res.ok) {
        this.status.set('unconfigured');
        return;
      }
      const config = (await res.json()) as PushConfigResponse;
      if (!config.enabled || !config.publicKey) {
        this.status.set('unconfigured');
        return;
      }
      this.publicKey = config.publicKey;

      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      this.status.set(existing ? 'subscribed' : 'disabled');
    } catch {
      this.status.set('unconfigured');
    }
  }

  async subscribe(): Promise<void> {
    if (!this.isBrowser || !this.publicKey) return;
    this.feedback.set(null);
    this.status.set('busy');

    try {
      const permission = await Notification.requestPermission();
      if (permission === 'denied') {
        this.status.set('denied');
        this.feedback.set('ブラウザ設定で通知がブロックされています。');
        return;
      }
      if (permission !== 'granted') {
        this.status.set('disabled');
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      let subscription = await reg.pushManager.getSubscription();
      if (!subscription) {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(this.publicKey),
        });
      }

      const res = await fetch('/api/push-subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription.toJSON()),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      this.status.set('subscribed');
      this.feedback.set('通知をONにしました。更新時にお知らせが届きます。');
    } catch {
      this.status.set('disabled');
      this.feedback.set('通知の登録に失敗しました。通信状況をご確認ください。');
    }
  }

  async unsubscribe(): Promise<void> {
    if (!this.isBrowser) return;
    this.feedback.set(null);
    this.status.set('busy');

    try {
      const reg = await navigator.serviceWorker.ready;
      const subscription = await reg.pushManager.getSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        await fetch('/api/push-subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        }).catch(() => {});
      }
      this.status.set('disabled');
      this.feedback.set('通知をOFFにしました。');
    } catch {
      this.status.set('subscribed');
      this.feedback.set('通知の解除に失敗しました。');
    }
  }
}
