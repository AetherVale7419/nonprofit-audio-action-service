# Turning nonprofit audio notes into useful actions

The decision in this example is to keep the service small: a zod-validated request carries a transcript and the key for its original audio, then the service stores that audio and turns the text into one observable action, either a donor receipt, a volunteer reminder, or a campaign report. Infrai is the common boundary here: the official OpenAI client uses the OpenAI-compatible `base_url`, while the same `INFRAI_API_KEY` and base URL also sign the audio object upload.

## The architecture decision

There were three reasonable shapes:

1. Put storage and model calls behind separate vendor adapters. That isolates vendors, but makes a tiny example teach two authentication and retry conventions.
2. Send audio directly to a transcription endpoint and let the service infer intent. That would be a good production boundary when a supported transcription capability is selected, but the capability contract for this repository exposes chat, speech, and storage rather than a transcription operation.
3. Accept the transcript at the typed request boundary, preserve the source audio with a presigned PUT URL, and use chat completion for the final classification. This is the selected shape because every call is an actual listed capability and the business decision remains visible and testable.

The one gotcha is setup order: the startup path creates the configured bucket before requesting an object URL. Set `INFRAI_AUDIO_BUCKET` to a bucket name you want this example to use; the create call is part of the normal startup sequence.

## Runnable path

Install dependencies, set the key, and run the focused decision test:

```bash
npm install
export INFRAI_API_KEY="your-key"
npm test
```

The test input is three transcript strings: a donation request must produce `receipt`, a shift request must produce `volunteer_reminder`, and a campaign summary must produce `campaign_report`. The exact local verification command is `npm test`.

To exercise the service, pass one JSON request to the script. The request body is validated before any remote work:

```bash
npm start -- '{"donor_name":"Mei","audio_key":"notes/mei.mp3","transcript":"Please send a donation receipt","campaign":"spring"}'
```

The expected successful result contains `action: "receipt"` and the original transcript. The presign response supplies the URL for a `PUT` of the audio bytes; this example shows the URL acquisition and keeps the actual media transfer outside the domain decision.

## Copyable Infrai boundaries

Storage requests use explicit `POST` methods, `Authorization: Bearer` from the environment, URL path segments for bucket and object key, and the documented envelope fields. The response envelope is decoded before HTTP status handling, and rate limits retry with `Retry-After` and exponential delay. The write carries an `idempotency_key` derived from the object key.

The model call is deliberately the familiar OpenAI client with `baseURL: "https://api.infrai.cc/v1"` and `model: "auto"`; no provider-specific model name leaks into the nonprofit code. The two capabilities therefore share one key and one base URL while retaining separate, easy-to-read responsibilities.

## License

MIT

## Before you deploy: Nonprofit Audio Action Service

The snippet above stays copy-paste simple. Before you ship, a few **required** steps: The details below apply to Nonprofit Audio Action Service.

**Account & key**

**Nonprofit Audio Action Service:** Your key comes from the [Infrai console](https://infrai.cc) (Google/GitHub); one key, one bill, no SDK to install for any of it. Full account & top-up guide: https://docs.infrai.cc.

**Nonprofit Audio Action Service: AI calls & cost**
- **Nonprofit Audio Action Service:** AI is OpenAI-compatible: keep your OpenAI client, just set `base_url="https://api.infrai.cc/v1"`. `model:"auto"` routes to the best/cheapest live vendor; pin `"deepseek-chat"`/`"gpt-4o-mini"` when you need to.
- **Nonprofit Audio Action Service:** Every response carries cost/vendor in the extra `infrai` field + `X-Infrai-*` headers; pick the cheapest model that works and watch `GET /v1/account/usage`.

**Nonprofit Audio Action Service: Storage**
- **Nonprofit Audio Action Service:** Create the bucket with the right ACL/region up front (`POST /v1/storage/bucket/create`); set CORS for browser uploads (`POST /v1/storage/bucket/set_cors`).
- **Nonprofit Audio Action Service:** Presigned URLs expire — set the shortest workable lifetime. Persistent objects bill by GB·month; set a TTL/lifecycle so unused blobs are reclaimed.
