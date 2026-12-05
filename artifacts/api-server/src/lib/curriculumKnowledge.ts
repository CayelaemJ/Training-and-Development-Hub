import { createHash } from "node:crypto";
import { pool } from "@workspace/db";
import { z } from "zod/v4";
import { validLanguage } from "./frameworkPolicy";
import { chunkMaterialText } from "./ragLexical";

const text = (max: number) => z.string().trim().min(1).max(max);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const approvalReference = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{2,119}$/);

export const curriculumSearchInput = z.object({
  level: text(28),
  subject: text(100),
  language: text(40).refine(validLanguage),
  question: z.string().trim().min(2).max(500),
}).strict();

const documentInput = z.object({
  countryCode: z.enum(["BW", "ZA"]),
  curriculumCode: text(80),
  curriculumVersion: text(120),
  level: text(28),
  subject: text(100),
  topic: text(160),
  language: text(40).refine(validLanguage),
  audience: z.enum(["learner", "governance"]),
  sourceUrl: z.url({ protocol: /^https$/ }).max(2048),
  title: text(240),
  issuingAuthority: text(160),
  licence: text(200),
  effectiveOn: z.iso.date(),
  documentVersion: text(120),
  documentSha256: hash,
}).strict();

const reviewInput = z.object({
  authenticity: approvalReference,
  licence: approvalReference,
  content: approvalReference,
  documentSha256: hash,
}).strict();

const authorityHosts = {
  BW: new Set(["www.gov.bw", "gov.bw", "www.bec.co.bw", "bec.co.bw", "elaws.gov.bw"]),
  ZA: new Set(["www.education.gov.za", "education.gov.za", "www.gov.za", "gov.za", "inforegulator.org.za"]),
};

function validSource(sourceUrl: string, country: keyof typeof authorityHosts): boolean {
  const url = new URL(sourceUrl);
  return authorityHosts[country].has(url.hostname) &&
    !url.username && !url.password && !url.port && !url.hash;
}

/** Ingest UTF-8 text verified against its manifest. Never fetches URLs or publishes. */
export async function quarantineCurriculumDocument(metadata: unknown, bytes: Buffer): Promise<{ id: string; duplicate: boolean }> {
  const doc = documentInput.parse(metadata);
  if (!validSource(doc.sourceUrl, doc.countryCode)) throw new Error("Use an authoritative source for this country.");
  if (bytes.length > 2_000_000 || createHash("sha256").update(bytes).digest("hex") !== doc.documentSha256) {
    throw new Error("The supplied extract exceeds size limits or does not match the manifest hash.");
  }
  const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const { chunks } = chunkMaterialText(source);
  const client = await pool.connect();
  const scope = [
    doc.countryCode, doc.curriculumCode, doc.curriculumVersion, doc.level, doc.subject,
    doc.topic, doc.language, doc.audience, doc.sourceUrl,
  ];
  const scopeHash = createHash("sha256").update(JSON.stringify(scope)).digest("hex");
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '3s'");
    const created = await client.query<{ id: string }>(`
      INSERT INTO curriculum_knowledge_documents
        (country_code, curriculum_code, curriculum_version, level, subject, topic, language,
         audience, source_url, title, issuing_authority, licence, effective_on, document_version, document_sha256, scope_sha256)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
      ON CONFLICT DO NOTHING RETURNING id::text AS id`,
    [...scope, doc.title, doc.issuingAuthority, doc.licence, doc.effectiveOn, doc.documentVersion, doc.documentSha256, scopeHash]);
    const inserted = created.rows[0];
    if (!inserted) {
      const existing = await client.query<{ id: string; hash: string }>(`
        SELECT id::text AS id, document_sha256 AS hash FROM curriculum_knowledge_documents
        WHERE scope_sha256 = $1 AND (document_version = $2 OR document_sha256 = $3)
        ORDER BY (document_version = $2) DESC LIMIT 1`,
      [scopeHash, doc.documentVersion, doc.documentSha256]);
      if (existing.rows[0]?.hash !== doc.documentSha256) throw new Error("This document version already has different content.");
      await client.query("COMMIT");
      return { id: existing.rows[0].id, duplicate: true };
    }
    await client.query(`
      INSERT INTO curriculum_knowledge_chunks(document_id, chunk_index, start_char, end_char, content, content_sha256)
      SELECT $1, chunk_index, start_char, end_char, content, content_sha256
      FROM jsonb_to_recordset($2::jsonb) AS x(
        chunk_index integer, start_char integer, end_char integer, content text, content_sha256 text)`,
    [inserted.id, JSON.stringify(chunks.map(chunk => ({
      chunk_index: chunk.chunkIndex,
      start_char: chunk.startChar,
      end_char: chunk.endChar,
      content: chunk.content,
      content_sha256: chunk.contentSha256,
    })))]);
    await client.query("COMMIT");
    return { id: inserted.id, duplicate: false };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Publish an independently reviewed hash and replace the previous version atomically. */
export async function publishCurriculumDocument(id: string, evidence: unknown): Promise<void> {
  if (!/^[1-9][0-9]{0,14}$/.test(id)) throw new Error("Invalid document identifier.");
  const review = reviewInput.parse(evidence);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '3s'");
    await client.query(`
      SELECT pg_advisory_xact_lock(hashtextextended(scope_sha256, 0))
      FROM curriculum_knowledge_documents WHERE id = $1`, [id]);
    const target = await client.query(`
      SELECT 1 FROM curriculum_knowledge_documents d
      WHERE d.id = $1 AND d.document_sha256 = $2 AND d.status = 'quarantined'
        AND d.effective_on <= CURRENT_DATE
        AND EXISTS (SELECT 1 FROM curriculum_knowledge_chunks c WHERE c.document_id = d.id)
        AND NOT EXISTS (
          SELECT 1 FROM curriculum_knowledge_documents newer
          WHERE newer.scope_sha256 = d.scope_sha256 AND newer.status = 'published'
            AND newer.effective_on > d.effective_on
        )
      FOR UPDATE`, [id, review.documentSha256]);
    if (target.rowCount !== 1) throw new Error("No quarantine entry is eligible for this reviewed hash.");
    await client.query(`
      UPDATE curriculum_knowledge_documents prior SET status = 'withdrawn'
      FROM curriculum_knowledge_documents new
      WHERE new.id = $1 AND prior.status = 'published'
        AND prior.scope_sha256 = new.scope_sha256`, [id]);
    await client.query(`
      UPDATE curriculum_knowledge_documents SET status = 'published', authenticity_reference = $2,
        licence_reference = $3, review_reference = $4, reviewed_at = now()
      WHERE id = $1`, [id, review.authenticity, review.licence, review.content]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function withdrawCurriculumDocument(id: string): Promise<boolean> {
  if (!/^[1-9][0-9]{0,14}$/.test(id)) throw new Error("Invalid document identifier.");
  const result = await pool.query(
    "UPDATE curriculum_knowledge_documents SET status = 'withdrawn' WHERE id = $1 AND status = 'published'",
    [id],
  );
  return result.rowCount === 1;
}

const questionWords = new Set("a an and as at by can how in is it of on the to we what which why with you".split(" "));

function keywordQuery(question: string): string {
  const words = question.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  return [...new Set(words.filter(word => !questionWords.has(word)))].slice(0, 20).join(" | ");
}

export type CurriculumPassage = {
  documentId: string;
  title: string;
  sourceUrl: string;
  issuingAuthority: string;
  documentVersion: string;
  documentSha256: string;
  countryCode: "ZA" | "BW";
  curriculumCode: string;
  curriculumVersion: string;
  topic: string;
  startChar: number;
  endChar: number;
  excerpt: string;
};

// Shared eligibility for option discovery and retrieval. This SQL contains no user input.
const visibleCurriculumDocuments = `
    WITH membership AS (
      SELECT 1 FROM organization_members WHERE organization_id = $1 AND user_id = $2
    ), framework AS MATERIALIZED (
      SELECT f.country_code, f.framework_code, f.settings, f.languages FROM education_framework_versions f
      WHERE f.organization_id = $1 AND EXISTS (SELECT 1 FROM membership)
      ORDER BY f.id DESC LIMIT 1
    ), eligible AS MATERIALIZED (
      SELECT d.* FROM curriculum_knowledge_documents d JOIN framework f
        ON d.country_code = f.country_code AND d.curriculum_code = f.framework_code
        AND d.curriculum_version = f.settings->>'curriculumVersion'
      JOIN institution_setup school ON school.organization_id = $1
        AND school.country_code = f.country_code AND school.status = 'submitted'
      WHERE d.status = 'published' AND d.audience = 'learner' AND d.effective_on <= CURRENT_DATE
        AND (f.settings->'levels') ? d.level AND f.languages ? d.language
    )
`;

type CurriculumOption = Pick<z.infer<typeof curriculumSearchInput>, "level" | "subject" | "language">;

export async function listCurriculumReadingOptions(organizationId: number, actorId: string) {
  const result = await pool.query<{ member: boolean; options: CurriculumOption[] }>(`
    ${visibleCurriculumDocuments}, choices AS (
      SELECT DISTINCT level, subject, language FROM eligible
      ORDER BY level, subject, language LIMIT 200
    )
    SELECT EXISTS (SELECT 1 FROM membership) AS member, COALESCE(
      (SELECT jsonb_agg(to_jsonb(choices) ORDER BY level, subject, language) FROM choices), '[]'::jsonb
    ) AS options
  `, [organizationId, actorId]);
  return { allowed: result.rows[0].member, options: result.rows[0].options };
}

/** Membership and active country/version are resolved inside the retrieval statement. */
export async function searchCurriculumKnowledge(
  organizationId: number,
  actorId: string,
  query: z.infer<typeof curriculumSearchInput>,
): Promise<{ allowed: boolean; passages: CurriculumPassage[] }> {
  const keywords = keywordQuery(query.question);
  const result = await pool.query<{ member: boolean; passages: CurriculumPassage[] }>(`
    ${visibleCurriculumDocuments}, matches AS (
      SELECT DISTINCT ON (d.id) d.id::text AS "documentId", d.title, d.source_url AS "sourceUrl",
        d.issuing_authority AS "issuingAuthority", d.document_version AS "documentVersion",
        d.document_sha256 AS "documentSha256",
        d.country_code AS "countryCode", d.curriculum_code AS "curriculumCode",
        d.curriculum_version AS "curriculumVersion", d.topic, c.start_char AS "startChar",
        c.end_char AS "endChar", c.content AS excerpt,
        ts_rank_cd(c.search_vector, to_tsquery('simple', $6), 32) AS score
      FROM eligible d JOIN curriculum_knowledge_chunks c ON c.document_id = d.id
      WHERE d.level = $3 AND d.subject = $4 AND d.language = $5
        AND $6 <> '' AND c.search_vector @@ to_tsquery('simple', $6)
      ORDER BY d.id, score DESC, c.chunk_index
    ), ranked AS (
      SELECT * FROM matches ORDER BY score DESC, "documentId" LIMIT 5
    )
    SELECT EXISTS (SELECT 1 FROM membership) AS member, COALESCE(
      (SELECT jsonb_agg(to_jsonb(ranked) - 'score' ORDER BY score DESC, "documentId") FROM ranked), '[]'::jsonb
    ) AS passages`, [organizationId, actorId, query.level, query.subject, query.language, keywords]);
  return { allowed: result.rows[0].member, passages: result.rows[0].passages };
}
