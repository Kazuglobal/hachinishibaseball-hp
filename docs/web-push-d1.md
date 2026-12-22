# 八戸西野球部OB会：Web Push 通知（Cloudflare D1 + VAPID）

外部サービス不要・無料で、PWA（「ホーム画面に追加」したアプリや対応ブラウザ）へ更新通知を送るための自前実装ガイドです。

## 構成

- `d1/push-subscriptions.sql`：購読情報（`endpoint` / `p256dh` / `auth`）を保存する専用 D1 テーブル
- `lib/webpush.js`：Web Crypto API のみで実装した VAPID 署名（RFC 8292）および `aes128gcm` ペイロード暗号化（RFC 8291）
- `functions/api/push-config.js`：`GET` で公開 VAPID キーと有効状態を返す
- `functions/api/push-subscribe.js`：`POST` で購読登録・更新、`DELETE` で解除
- `functions/api/push-send.js`：`POST`（`Authorization: Bearer <PUSH_ADMIN_TOKEN>` 必須）で全購読者へ一斉送信（`404`/`410` の無効購読は自動削除）
- `public/sw.js`：`push` 受信表示と `notificationclick` でのページ遷移
- `src/services/push-notification.service.ts` + フッター UI：通知の ON/OFF 切替（iPhone の未インストール状態も案内）

---

## 本番セットアップ（Cloudflare Pages）

### 1. 専用 D1 データベースを作成してテーブルを適用
1. Cloudflare ダッシュボードで専用 D1（例：`hachinishi-push-subscriptions`）を作成
2. `d1/push-subscriptions.sql` を適用：
   ```bash
   npx wrangler d1 execute hachinishi-push-subscriptions --remote --file=d1/push-subscriptions.sql
   ```
3. Pages プロジェクトの **Settings > Bindings > Add > D1 database** で、変数名 **`PUSH_SUBSCRIPTIONS_DB`** としてバインド

### 2. VAPID キーペアを生成
ローカルの Node.js で一度だけ実行します（秘密鍵は絶対に Git にコミットしないでください）。

```bash
node -e "
const crypto = require('node:crypto');
const ecdh = crypto.createECDH('prime256v1');
ecdh.generateKeys();
const pub = ecdh.getPublicKey(null, 'uncompressed').toString('base64url');
const priv = ecdh.getPrivateKey().toString('base64url');
const admin = crypto.randomBytes(32).toString('base64url');
console.log('VAPID_PUBLIC_KEY=' + pub);
console.log('VAPID_PRIVATE_KEY=' + priv);
console.log('PUSH_ADMIN_TOKEN=' + admin);
"
```

### 3. 環境変数・シークレットを設定して再デプロイ
Pages プロジェクトの **Settings > Environment variables** に以下を設定します。

- `VAPID_PUBLIC_KEY`（Plaintext でOK）
- `VAPID_PRIVATE_KEY`（**Secret / 暗号化**）
- `PUSH_ADMIN_TOKEN`（**Secret / 暗号化**）
- `VAPID_SUBJECT`（任意。未設定時は `https://hachinohenishibaseball.com`）

---

## 通知の送り方

```bash
curl -X POST https://hachinohenishibaseball.com/api/push-send \
  -H "Authorization: Bearer <PUSH_ADMIN_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "試合結果を更新しました",
    "body": "春季大会のスコアと戦評を掲載しました。",
    "url": "/match-results"
  }'
```

レスポンス例：
```json
{ "ok": true, "total": 12, "sent": 12, "failed": 0, "removed": 0 }
```
