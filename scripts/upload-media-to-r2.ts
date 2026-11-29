/**
 * Upload a folder under public/media/ to the private R2 bucket, keyed exactly as
 * src/lib/storage/r2.ts reads it: "/media/x/y.mp3" in the DB → object "media/x/y.mp3".
 * Objects already present with the same size are skipped, so re-running is safe.
 *
 *   npx tsx scripts/upload-media-to-r2.ts public/media/tcf/listening            # dry run
 *   npx tsx scripts/upload-media-to-r2.ts public/media/tcf/listening --upload
 *
 * Needs CLOUDFLARE_R2_ACCOUNT_ID / _ACCESS_KEY_ID / _SECRET_ACCESS_KEY / _BUCKET.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const CONTENT_TYPES: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

async function remoteSize(s3: S3Client, bucket: string, key: string): Promise<number | null> {
  try {
    const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return head.ContentLength ?? null;
  } catch (e) {
    if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}

async function main() {
  const dir = process.argv[2];
  const upload = process.argv.includes("--upload");
  const publicDir = path.resolve("public");
  const root = dir ? path.resolve(dir) : "";
  if (!dir || !root.startsWith(path.join(publicDir, "media") + path.sep)) {
    throw new Error("Usage: upload-media-to-r2.ts public/media/<folder> [--upload]");
  }

  const env = (name: string) => {
    const value = process.env[`CLOUDFLARE_R2_${name}`]?.trim();
    if (!value) throw new Error(`CLOUDFLARE_R2_${name} is not set.`);
    return value;
  };
  const bucket = env("BUCKET");
  const s3 = new S3Client({
    region: "auto",
    endpoint: `https://${env("ACCOUNT_ID")}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: env("ACCESS_KEY_ID"), secretAccessKey: env("SECRET_ACCESS_KEY") },
  });

  const files = listFiles(root).filter((f) => CONTENT_TYPES[path.extname(f).toLowerCase()]);
  let same = 0;
  let sent = 0;
  let pending = 0;
  const failed: string[] = [];
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const file = files[next++];
      const key = path.relative(publicDir, file).split(path.sep).join("/");
      const size = statSync(file).size;
      try {
        if ((await remoteSize(s3, bucket, key)) === size) {
          same++;
        } else if (!upload) {
          pending++;
        } else {
          await s3.send(new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: readFileSync(file),
            ContentType: CONTENT_TYPES[path.extname(file).toLowerCase()],
          }));
          sent++;
          if (sent % 50 === 0) console.log(`  uploaded ${sent}…`);
        }
      } catch (e) {
        failed.push(`${key}: ${(e as Error).message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));

  console.log(
    `${upload ? "UPLOAD" : "DRY RUN"} ${path.relative(process.cwd(), root)}: ${files.length} files · ` +
      `${same} already in R2 · ${upload ? `${sent} uploaded` : `${pending} to upload`} · ${failed.length} failed`,
  );
  for (const f of failed) console.log(`  FAILED ${f}`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
