import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import { imageSize } from "image-size";
import { unzipSync, strFromU8 } from "fflate";
import {
  MAX_FILE_BYTES,
  MaterialReadError,
  materialExtension,
  validateMaterial,
} from "./uploadPolicy";

export async function readObjectBuffer(
  stream: NodeJS.ReadableStream,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of stream) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += b.length;
    if (bytes > MAX_FILE_BYTES)
      throw new MaterialReadError("Choose a file of 30 MB or less.");
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}
function xmlText(xml: string) {
  return xml
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, v) => {
      const n =
        v[0].toLowerCase() === "x" ? parseInt(v.slice(1), 16) : Number(v);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
    })
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
function officeEntries(buffer: Buffer) {
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b)
    throw new MaterialReadError(
      "This Office file cannot be opened. Save a fresh copy and upload it again.",
    );
  let expanded = 0,
    entries = 0;
  return unzipSync(buffer, {
    filter(file) {
      expanded += file.originalSize;
      entries++;
      if (expanded > 32 * 1024 * 1024 || entries > 5000)
        throw new MaterialReadError(
          "This document expands to a very large file. Split it into smaller documents.",
        );
      return /^(?:word\/document|ppt\/slides\/slide\d+|xl\/sharedStrings|xl\/worksheets\/sheet\d+)\.xml$/.test(
        file.name,
      );
    },
  });
}
function textRecognitionUnavailable(): never {
  throw new MaterialReadError(
    "This file needs text recognition. Upload a text-based PDF, DOCX or text file to read it here.",
  );
}

export async function extractMaterialText(
  fileName: string,
  buffer: Buffer,
  _options: { allowAiReading?: boolean } = {},
): Promise<string> {
  buffer = Buffer.from(buffer);
  validateMaterial(fileName, buffer.length);
  const ext = materialExtension(fileName);
  let text = "";
  try {
    if (ext === "pdf") {
      if (!buffer.subarray(0, 1024).includes(Buffer.from("%PDF-")))
        throw new MaterialReadError(
          "This is not a readable PDF. Open it and save a fresh PDF copy.",
        );
      const parser = new PDFParse({ data: buffer });
      try {
        const result = await parser.getText();
        const unreadable = result.pages.filter(
          (p) => p.text.trim().length < 30,
        );
        if (unreadable.length) textRecognitionUnavailable();
        text = result.pages.map((p) => p.text).join("\n\n");
      } finally {
        await parser.destroy();
      }
    } else if (["docx", "pptx", "xlsx"].includes(ext)) {
      const entries = officeEntries(buffer);
      if (ext === "docx")
        text = (await mammoth.extractRawText({ buffer })).value;
      else if (ext === "pptx")
        text = Object.keys(entries)
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
          .map((name) => xmlText(strFromU8(entries[name])))
          .join("\n");
      else {
        const strings = [
          ...strFromU8(
            entries["xl/sharedStrings.xml"] ?? new Uint8Array(),
          ).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g),
        ].map((m) => xmlText(m[1]));
        text = Object.keys(entries)
          .filter((n) => n.includes("/worksheets/"))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
          .map(
            (name) =>
              name +
              "\n" +
              [
                ...strFromU8(entries[name]).matchAll(
                  /<row\b[^>]*>([\s\S]*?)<\/row>/g,
                ),
              ]
                .map((row) =>
                  [...row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)]
                    .map((c) => {
                      const value =
                        /<v[^>]*>([\s\S]*?)<\/v>/.exec(c[2])?.[1] ?? "";
                      return (
                        (/r="([^"]+)"/.exec(c[1])?.[1] ?? "") +
                        ": " +
                        (/t="s"/.test(c[1])
                          ? (strings[Number(value)] ?? "")
                          : xmlText(c[2]))
                      );
                    })
                    .join(" | "),
                )
                .join("\n"),
          )
          .join("\n\n");
      }
    } else if (["png", "jpg", "jpeg", "webp"].includes(ext)) {
      const {width, height, type} = imageSize(buffer);
      if (type !== (ext === "jpeg" ? "jpg" : ext)) {
        throw new MaterialReadError("The image does not match its filename. Save it in the intended format and try again.");
      }
      if (!width || !height || width * height > 40_000_000) {
        throw new MaterialReadError("This image is too large to process safely. Resize it and try again.");
      }
      textRecognitionUnavailable();
    } else {
      if (buffer.includes(0) && !(buffer[0] === 0xff && buffer[1] === 0xfe))
        throw new MaterialReadError(
          "This does not look like a text file. Save it as UTF-8 text or upload the original document.",
        );
      text =
        buffer[0] === 0xff && buffer[1] === 0xfe
          ? buffer.subarray(2).toString("utf16le")
          : buffer.toString("utf8");
    }
  } catch (e) {
    if (e instanceof MaterialReadError) throw e;
    throw new MaterialReadError(
      ext === "pdf"
        ? "We could not open this PDF. If it is password-protected, unlock it and save a new copy."
        : "We could not read this file. Open it, save a fresh copy in a supported format and try again.",
    );
  }
  text = text
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .trim();
  if (text.length < 30)
    throw new MaterialReadError(
      "We found too little readable text. Add a fuller page of notes or try a clearer copy.",
    );
  if (text.length > 2_000_000)
    throw new MaterialReadError(
      "This document contains too much text for one upload. Split it into chapters or sections.",
    );
  return text;
}
