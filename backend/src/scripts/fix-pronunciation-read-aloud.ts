import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';

const prisma = new PrismaClient();

function parseBilingualInstruction(raw: string) {
  const match = raw.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (match) {
    return {
      instructionZh: match[1].trim(),
      instructionVi: match[2].trim(),
    };
  }
  return {
    instructionZh: /[\u4e00-\u9fff]/.test(raw) ? raw.trim() : '',
    instructionVi: /[\u4e00-\u9fff]/.test(raw) ? '' : raw.trim(),
  };
}

function normalizeAudioPath(rawAudio: string | null, setAudioUrl: string | null): string | null {
  if (!rawAudio || !rawAudio.trim()) return null;
  const trimmed = rawAudio.trim();
  if (trimmed.startsWith('/media/') || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (setAudioUrl && setAudioUrl.includes('/')) {
    const baseDir = setAudioUrl.slice(0, setAudioUrl.lastIndexOf('/') + 1);
    const candidate = `${baseDir}${trimmed}`;
    const diskPath = path.resolve(process.cwd(), 'public', candidate.replace(/^\/+/, ''));
    if (fs.existsSync(diskPath)) {
      return candidate;
    }
  }
  return null;
}

async function main() {
  console.log('Scanning dev.db for misclassified TEXT_INPUT pronunciation questions...');
  const candidates = await prisma.practiceQuestion.findMany({
    where: {
      type: 'TEXT_INPUT',
      exerciseSet: {
        version: {
          status: { in: ['DRAFT', 'IN_REVIEW', 'REVISION_REQUIRED'] },
        },
      },
    },
    include: {
      exerciseSet: {
        select: {
          code: true,
          audioUrl: true,
          version: { select: { id: true, status: true } },
        },
      },
    },
  });

  const fixedCodes: string[] = [];

  for (const q of candidates) {
    let promptObj: Record<string, any> = {};
    try {
      promptObj = JSON.parse(q.prompt);
    } catch {
      continue;
    }

    const combined = `${promptObj.instruction || ''} ${promptObj.content || ''} ${promptObj.text || ''}`;
    const isBlankFill =
      typeof promptObj.promptText === 'string' && promptObj.promptText.includes('_');
    const isReadAloudTask =
      !isBlankFill &&
      (/朗读|đọc to|đọc thành tiếng/i.test(combined) ||
        q.code.includes('PRONUNCIATION'));

    if (!isReadAloudTask) continue;

    const rawContent = String(
      promptObj.content || promptObj.text || promptObj.sentence || promptObj.wordZh || ''
    ).trim();
    const tokens = rawContent
      .split(/[·|\n,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const items = (tokens.length > 0 ? tokens : rawContent.split(/\s+/).filter(Boolean)).map((tok) =>
      /[\u4e00-\u9fff]/.test(tok) ? { text: tok, pinyin: '' } : { text: tok, pinyin: tok }
    );

    const { instructionZh, instructionVi } = parseBilingualInstruction(
      String(promptObj.instruction || '')
    );
    const normalizedAudio = normalizeAudioPath(
      promptObj.sampleAudioUrl || promptObj.audioUrl || q.sourceAudio,
      q.exerciseSet.audioUrl
    );

    const nextPrompt: Record<string, any> = {
      instructionZh: promptObj.instructionZh || instructionZh,
      instructionVi: promptObj.instructionVi || instructionVi,
      instruction: promptObj.instruction || instructionZh || instructionVi,
      showPinyin: true,
      items,
      ...(normalizedAudio ? { sampleAudioUrl: normalizedAudio } : {}),
    };

    await prisma.practiceQuestion.update({
      where: { id: q.id },
      data: {
        type: 'READ_ALOUD',
        score: 0,
        sourceAudio: normalizedAudio,
        prompt: JSON.stringify(nextPrompt),
        answer: JSON.stringify({ mode: 'SELF_PRACTICE' }),
      },
    });

    fixedCodes.push(`${q.code} (id=${q.id}, items=${items.length}, audio=${normalizedAudio || 'none'})`);
  }

  console.log(`Fixed ${fixedCodes.length} question(s):`);
  for (const line of fixedCodes) {
    console.log(` - ${line}`);
  }
}

main()
  .catch((err) => {
    console.error('Error:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
