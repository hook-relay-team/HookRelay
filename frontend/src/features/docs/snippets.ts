import type { CodeTab } from '@/components';

/**
 * Receiver-side verification, shared by the endpoint page and the docs page.
 * All three: check the headers exist, reject timestamps outside a 5 minute window (replay
 * protection), compute HMAC-SHA256 over `${id}.${timestamp}.${rawBody}` with the decoded secret,
 * and compare in constant time against every space-separated `v1,` signature (rotation).
 */
export const NODE_VERIFY = `import crypto from 'node:crypto';

const TOLERANCE_SECONDS = 5 * 60;

// \`rawBody\` must be the exact bytes received (a string or Buffer), not re-serialized JSON.
export function verifyWebhook(secret, headers, rawBody) {
  const id = headers['webhook-id'];
  const timestamp = headers['webhook-timestamp'];
  const signatures = headers['webhook-signature'];
  if (!id || !timestamp || !signatures) throw new Error('Missing webhook headers');

  // Reject old (or far-future) timestamps: this stops captured requests being replayed.
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > TOLERANCE_SECONDS) {
    throw new Error('Timestamp outside tolerance');
  }

  // The secret is "whsec_" + base64; the HMAC key is the decoded bytes.
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = crypto
    .createHmac('sha256', key)
    .update(\`\${id}.\${timestamp}.\${rawBody}\`)
    .digest();

  // During secret rotation several space-separated signatures are sent; any one may match.
  const valid = signatures.split(' ').some((part) => {
    const [version, signature] = part.split(',');
    if (version !== 'v1' || !signature) return false;
    const given = Buffer.from(signature, 'base64');
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
  if (!valid) throw new Error('Invalid signature');
}

// Express: keep the raw body for verification.
//   app.post('/webhooks', express.raw({ type: 'application/json' }), (req, res) => {
//     verifyWebhook(process.env.HOOKRELAY_SECRET, req.headers, req.body.toString('utf8'));
//     const event = JSON.parse(req.body.toString('utf8'));
//     res.sendStatus(200);
//   });
`;

export const PYTHON_VERIFY = `import base64
import hashlib
import hmac
import time

TOLERANCE_SECONDS = 5 * 60


def verify_webhook(secret: str, headers: dict, raw_body: bytes) -> None:
    """Raises ValueError if the request is not a valid, recent HookRelay webhook.

    raw_body must be the exact bytes received, not re-serialized JSON.
    """
    msg_id = headers.get("webhook-id")
    timestamp = headers.get("webhook-timestamp")
    signatures = headers.get("webhook-signature")
    if not (msg_id and timestamp and signatures):
        raise ValueError("Missing webhook headers")

    # Reject old (or far-future) timestamps: this stops captured requests being replayed.
    if abs(time.time() - int(timestamp)) > TOLERANCE_SECONDS:
        raise ValueError("Timestamp outside tolerance")

    # The secret is "whsec_" + base64; the HMAC key is the decoded bytes.
    key = base64.b64decode(secret.removeprefix("whsec_"))
    signed = f"{msg_id}.{timestamp}.".encode() + raw_body
    expected = hmac.new(key, signed, hashlib.sha256).digest()

    # During secret rotation several space-separated signatures are sent; any one may match.
    for part in signatures.split(" "):
        version, _, signature = part.partition(",")
        if version == "v1" and hmac.compare_digest(base64.b64decode(signature), expected):
            return
    raise ValueError("Invalid signature")
`;

export const GO_VERIFY = `package webhook

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strconv"
	"strings"
	"time"
)

const tolerance = 5 * time.Minute

// Verify checks a HookRelay webhook. body must be the exact bytes received.
func Verify(secret, id, timestamp, signatures string, body []byte) error {
	if id == "" || timestamp == "" || signatures == "" {
		return errors.New("missing webhook headers")
	}

	// Reject old (or far-future) timestamps: this stops captured requests being replayed.
	sec, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil {
		return errors.New("invalid timestamp")
	}
	if age := time.Since(time.Unix(sec, 0)); age > tolerance || age < -tolerance {
		return errors.New("timestamp outside tolerance")
	}

	// The secret is "whsec_" + base64; the HMAC key is the decoded bytes.
	key, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(secret, "whsec_"))
	if err != nil {
		return err
	}
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(id + "." + timestamp + "."))
	mac.Write(body)
	expected := mac.Sum(nil)

	// During secret rotation several space-separated signatures are sent; any one may match.
	for _, part := range strings.Split(signatures, " ") {
		version, sig, ok := strings.Cut(part, ",")
		if !ok || version != "v1" {
			continue
		}
		given, err := base64.StdEncoding.DecodeString(sig)
		if err == nil && hmac.Equal(given, expected) { // constant-time comparison
			return nil
		}
	}
	return errors.New("invalid signature")
}
`;

export const verifyTabs: CodeTab[] = [
  { id: 'node', label: 'Node.js', language: 'javascript', code: NODE_VERIFY },
  { id: 'python', label: 'Python', language: 'python', code: PYTHON_VERIFY },
  { id: 'go', label: 'Go', language: 'go', code: GO_VERIFY },
];

export const sendTabs = (origin: string): CodeTab[] => [
  {
    id: 'curl',
    label: 'cURL',
    language: 'bash',
    code: `curl -X POST ${origin}/api/v1/events \\
  -H "Authorization: Bearer hr_live_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: order-1042-paid" \\
  -d '{
    "eventType": "invoice.paid",
    "payload": { "invoiceId": "inv_1042", "amount": 4900 }
  }'`,
  },
  {
    id: 'node',
    label: 'Node.js',
    language: 'javascript',
    code: `const res = await fetch('${origin}/api/v1/events', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.HOOKRELAY_API_KEY}\`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    eventType: 'invoice.paid',
    payload: { invoiceId: 'inv_1042', amount: 4900 },
    idempotencyKey: 'order-1042-paid',
  }),
});
const { id } = await res.json(); // 202 Accepted: the event is stored and queued`,
  },
  {
    id: 'python',
    label: 'Python',
    language: 'python',
    code: `import os
import requests

res = requests.post(
    "${origin}/api/v1/events",
    headers={"Authorization": f"Bearer {os.environ['HOOKRELAY_API_KEY']}"},
    json={
        "eventType": "invoice.paid",
        "payload": {"invoiceId": "inv_1042", "amount": 4900},
        "idempotencyKey": "order-1042-paid",
    },
)
event_id = res.json()["id"]  # 202 Accepted: the event is stored and queued`,
  },
];
