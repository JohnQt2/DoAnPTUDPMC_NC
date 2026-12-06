export interface RichOptionItem {
  key: string;
  text: string;
  imageUrl?: string | null;
}

export interface SharedOptionMeta {
  option_id: string;
  label: string;
  text?: string | null;
  pinyin?: string | null;
  image_url?: string | null;
  is_example?: boolean;
}

export interface GroupExampleMeta {
  prompt_text?: string | null;
  pinyin?: string | null;
  image_url?: string | null;
  audio_url?: string | null;
  answer_option_id?: string | null;
  answer_label?: string | null;
  explanation?: string | null;
}

export interface QuestionGroupMeta {
  groupKey: string;
  groupType: 'MATCHING_IMAGE' | 'MATCHING_TEXT' | 'FILL_BLANK';
  title?: string | null;
  instruction?: string | null;
  orderIndex?: number;
  imageUrl?: string | null;
  audioUrl?: string | null;
  sharedOptions: SharedOptionMeta[];
  example?: GroupExampleMeta | null;
  childIndex?: number;
  correctOptionId?: string | null;
}

export interface QuestionRichMeta {
  imageUrl?: string | null;
  audioUrl?: string | null;
  sectionAudioUrl?: string | null;
  sectionType?: 'LISTENING' | 'READING' | 'WRITING' | null;
  sectionTitle?: string | null;
  sectionDurationMinutes?: number | null;
  sectionOrderIndex?: number | null;
  subPartLabel?: string | null;
  orderIndex?: number | null;
  questionNumber?: number | null;
  points?: number;
  isExample?: boolean;
  groupMeta?: QuestionGroupMeta | null;
  setTitle?: string | null;
  setDescription?: string | null;
  passScore?: number | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
}

export interface ParsedQuestionPayload {
  options: any[];
  meta: QuestionRichMeta;
  isRich: boolean;
}

const AUDIO_EXT_RE = /\.(mp3|m4a|wav|ogg|aac)(\?|$)/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg)(\?|$)/i;

export function parseQuestionPayload(
  rawOptionsJson?: string | null,
  fallbackMediaUrl?: string | null
): ParsedQuestionPayload {
  const defaultMeta: QuestionRichMeta = {};
  if (fallbackMediaUrl) {
    if (AUDIO_EXT_RE.test(fallbackMediaUrl)) {
      defaultMeta.audioUrl = fallbackMediaUrl;
    } else if (IMAGE_EXT_RE.test(fallbackMediaUrl)) {
      defaultMeta.imageUrl = fallbackMediaUrl;
    }
  }

  if (!rawOptionsJson) {
    return { options: [], meta: defaultMeta, isRich: false };
  }

  try {
    const parsed = JSON.parse(rawOptionsJson);
    if (Array.isArray(parsed)) {
      return { options: parsed, meta: defaultMeta, isRich: false };
    }
    if (parsed && typeof parsed === 'object' && parsed.__rich === true) {
      const meta: QuestionRichMeta = {
        ...defaultMeta,
        ...(parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {}),
      };
      return {
        options: Array.isArray(parsed.options) ? parsed.options : [],
        meta,
        isRich: true,
      };
    }
  } catch {
    // Fallback on malformed JSON
  }

  return { options: [], meta: defaultMeta, isRich: false };
}

export function normalizeRichOptions(
  rawOptions: Array<string | RichOptionItem> | undefined,
  questionType?: string
): Array<string | RichOptionItem> {
  if (questionType === 'TRUE_FALSE') {
    return [
      { key: 'TRUE', text: 'Đúng (对)' },
      { key: 'FALSE', text: 'Sai (错)' },
    ];
  }
  if (questionType === 'WRITING_FILL' || questionType === 'WRITING_ESSAY') {
    return [];
  }
  if (!Array.isArray(rawOptions)) return [];

  return rawOptions.map((opt, idx) => {
    const fallbackKey = String.fromCharCode(65 + idx);
    if (typeof opt === 'string') {
      const m = opt.match(/^([A-Za-z])[\.\:\)\-\s]+([\s\S]*)$/);
      if (m) {
        return { key: m[1].toUpperCase(), text: m[2].trim() };
      }
      return { key: fallbackKey, text: opt };
    }
    return {
      key: String(opt.key || fallbackKey).toUpperCase(),
      text: String(opt.text ?? ''),
      ...(opt.imageUrl ? { imageUrl: opt.imageUrl } : {}),
    };
  });
}

function hasAnyRichMeta(meta: QuestionRichMeta): boolean {
  return Boolean(
    meta.imageUrl ||
      meta.audioUrl ||
      meta.sectionAudioUrl ||
      meta.sectionType ||
      meta.sectionTitle ||
      meta.sectionDurationMinutes ||
      meta.sectionOrderIndex ||
      meta.subPartLabel ||
      meta.orderIndex !== undefined ||
      meta.questionNumber !== undefined ||
      (meta.points !== undefined && meta.points !== null) ||
      meta.isExample ||
      meta.groupMeta ||
      meta.setTitle ||
      meta.setDescription ||
      meta.passScore !== undefined ||
      meta.shuffleQuestions ||
      meta.shuffleOptions
  );
}

export function buildQuestionOptionsJson(params: {
  optionsJson?: string;
  options?: Array<string | RichOptionItem>;
  questionType?: string;
  meta?: Partial<QuestionRichMeta>;
  existingOptionsJson?: string | null;
}): string {
  const existing = params.existingOptionsJson
    ? parseQuestionPayload(params.existingOptionsJson)
    : null;

  let resolvedOptions: any[] = existing?.options || [];
  let explicitOptionsFromJson = false;

  if (params.options !== undefined) {
    resolvedOptions = normalizeRichOptions(params.options, params.questionType);
  } else if (params.optionsJson !== undefined) {
    const parsedIncoming = parseQuestionPayload(params.optionsJson);
    resolvedOptions = parsedIncoming.options;
    explicitOptionsFromJson = true;
    if (parsedIncoming.isRich) {
      params.meta = { ...parsedIncoming.meta, ...(params.meta || {}) };
    }
  } else if (
    params.questionType === 'TRUE_FALSE' ||
    params.questionType === 'WRITING_FILL' ||
    params.questionType === 'WRITING_ESSAY'
  ) {
    resolvedOptions = normalizeRichOptions(resolvedOptions, params.questionType);
  }

  const mergedMeta: QuestionRichMeta = {
    ...(existing?.meta || {}),
    ...(params.meta || {}),
  };

  // Clean null/undefined empty strings cleanly
  const cleanMeta: QuestionRichMeta = {};
  for (const [k, v] of Object.entries(mergedMeta)) {
    if (v !== undefined && v !== null && v !== '') {
      (cleanMeta as any)[k] = v;
    }
  }

  const hasOptionImages = resolvedOptions.some(
    (o) => typeof o === 'object' && o !== null && Boolean(o.imageUrl)
  );
  const shouldUseRichEnvelope =
    hasAnyRichMeta(cleanMeta) || hasOptionImages || Boolean(existing?.isRich);

  if (!shouldUseRichEnvelope && explicitOptionsFromJson && params.optionsJson) {
    return params.optionsJson;
  }

  if (!shouldUseRichEnvelope) {
    return JSON.stringify(resolvedOptions);
  }

  return JSON.stringify({
    __rich: true,
    options: resolvedOptions,
    meta: cleanMeta,
  });
}

export function enrichQuestionRecord(q: any) {
  const parsed = parseQuestionPayload(q.options_json, q.mediaResource?.public_url || null);
  const m = parsed.meta;
  return {
    ...q,
    options: parsed.options,
    imageUrl: m.imageUrl || null,
    audioUrl: m.audioUrl || null,
    sectionAudioUrl: m.sectionAudioUrl || null,
    sectionType: m.sectionType || inferSectionTypeFromSkill(q.skill_category),
    sectionTitle: m.sectionTitle || null,
    sectionDurationMinutes: m.sectionDurationMinutes ?? null,
    sectionOrderIndex: m.sectionOrderIndex ?? null,
    subPartLabel: m.subPartLabel || null,
    points: m.points ?? 5,
    isExample: Boolean(m.isExample),
    groupMeta: m.groupMeta || null,
    setTitle: m.setTitle || null,
    setDescription: m.setDescription || null,
    passScore: m.passScore ?? null,
    shuffleQuestions: Boolean(m.shuffleQuestions),
    shuffleOptions: Boolean(m.shuffleOptions),
    mediaUrl: m.audioUrl || m.imageUrl || q.mediaResource?.public_url || null,
  };
}

export function inferSectionTypeFromSkill(skill?: string | null): 'LISTENING' | 'READING' | 'WRITING' {
  const s = String(skill || '').toUpperCase();
  if (s === 'LISTENING' || s === 'TONE' || s === 'PINYIN') return 'LISTENING';
  if (s === 'WRITING') return 'WRITING';
  return 'READING';
}

export function defaultSectionTitle(sectionType: 'LISTENING' | 'READING' | 'WRITING', idx: number): string {
  if (sectionType === 'LISTENING') return `Phần ${idx + 1}: Nghe hiểu (听力理解)`;
  if (sectionType === 'WRITING') return `Phần ${idx + 1}: Viết (书写)`;
  return `Phần ${idx + 1}: Đọc hiểu (阅读理解)`;
}

export function normalizeHskNumber(raw: string | number | null | undefined): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.min(6, Math.max(1, Math.round(raw)));
  }
  const match = String(raw || '').match(/([1-6])/);
  return match ? parseInt(match[1], 10) : 1;
}

export function mapQuestionTypeToEditor(qType: string): string {
  const t = String(qType || '').toUpperCase();
  if (
    t === 'TRUE_FALSE' ||
    t === 'MCQ' ||
    t === 'MCQ_ABC' ||
    t === 'MCQ_ABCD' ||
    t === 'MCQ_ABCDEF' ||
    t === 'WRITING_FILL' ||
    t === 'WRITING_ESSAY'
  ) {
    return t === 'MCQ_ABC' || t === 'MCQ_ABCD' || t === 'MCQ_ABCDEF' ? 'MCQ' : t;
  }
  if (t === 'SYNTAX_SCRAMBLE') return 'WRITING_FILL';
  return 'MCQ';
}

export function reconstructQuestionSetEditorData(test: {
  test_id: number;
  title: string;
  passing_score: number;
  time_limit_mins: number;
  is_published: boolean;
  testQuestions: Array<{
    order_index: number;
    question: any;
  }>;
}) {
  const enriched = test.testQuestions.map((tq) => ({
    linkOrder: tq.order_index,
    q: enrichQuestionRecord(tq.question),
  }));

  const firstMeta = enriched[0]?.q;
  const titleLevelMatch = test.title.match(/HSK\s*([1-6])/i);
  const hskLevel = normalizeHskNumber(
    firstMeta?.difficulty_level || (titleLevelMatch ? titleLevelMatch[1] : 1)
  );

  // Group into sections preserving section order
  type SectionBucket = {
    key: string;
    section_type: 'LISTENING' | 'READING' | 'WRITING';
    title: string;
    order_index: number;
    duration_minutes: number;
    audio_url: string;
    questions: any[];
    groupsMap: Map<string, any>;
  };

  const sectionsMap = new Map<string, SectionBucket>();

  enriched.forEach(({ linkOrder, q }, idx) => {
    const secType: 'LISTENING' | 'READING' | 'WRITING' =
      q.sectionType || inferSectionTypeFromSkill(q.skill_category);
    const secOrder = Number(q.sectionOrderIndex || 0);
    const secKey = q.sectionTitle
      ? `${secType}::${q.sectionTitle}`
      : secType;

    let bucket = sectionsMap.get(secKey);
    if (!bucket) {
      const bucketIdx = sectionsMap.size;
      bucket = {
        key: secKey,
        section_type: secType,
        title: q.sectionTitle || defaultSectionTitle(secType, bucketIdx),
        order_index: secOrder || bucketIdx + 1,
        duration_minutes: q.sectionDurationMinutes || Math.max(5, Math.round((test.time_limit_mins || 15) / 2)),
        audio_url: q.sectionAudioUrl || '',
        questions: [],
        groupsMap: new Map(),
      };
      sectionsMap.set(secKey, bucket);
    } else if (!bucket.audio_url && q.sectionAudioUrl) {
      bucket.audio_url = q.sectionAudioUrl;
    }

    const editorType = mapQuestionTypeToEditor(q.question_type);
    const editorOptions = normalizeRichOptions(q.options, editorType).map((o, oIdx) =>
      typeof o === 'string'
        ? { key: String.fromCharCode(65 + oIdx), text: o }
        : { key: o.key, text: o.text, ...(o.imageUrl ? { imageUrl: o.imageUrl } : {}) }
    );

    const draftQuestion = {
      id: q.question_id,
      question_number: idx + 1,
      order_index: linkOrder,
      is_example: Boolean(q.isExample),
      sub_part_label: q.subPartLabel || '',
      question_type: editorType,
      skill_category: q.skill_category || secType,
      prompt_text: q.content || '',
      image_url: q.imageUrl || '',
      audio_url: q.audioUrl || '',
      options:
        editorType === 'MCQ' && editorOptions.length < 2
          ? [
              { key: 'A', text: '' },
              { key: 'B', text: '' },
              { key: 'C', text: '' },
              { key: 'D', text: '' },
            ]
          : editorOptions,
      correct_answer: q.correct_answer || (editorType === 'TRUE_FALSE' ? 'TRUE' : editorType === 'MCQ' ? 'A' : ''),
      correct_option_id: q.groupMeta?.correctOptionId || '',
      explanation: q.explanation || '',
      points: typeof q.points === 'number' ? q.points : 5,
    };

    if (q.groupMeta && q.groupMeta.groupKey) {
      const gKey = q.groupMeta.groupKey;
      let grp = bucket.groupsMap.get(gKey);
      if (!grp) {
        grp = {
          group_key: gKey,
          group_type: q.groupMeta.groupType || 'MATCHING_IMAGE',
          title: q.groupMeta.title || 'Nhóm ghép nối',
          instruction: q.groupMeta.instruction || '',
          order_index: q.groupMeta.orderIndex ?? linkOrder,
          image_url: q.groupMeta.imageUrl || '',
          audio_url: q.groupMeta.audioUrl || '',
          shared_options: Array.isArray(q.groupMeta.sharedOptions) ? q.groupMeta.sharedOptions : [],
          example: q.groupMeta.example || null,
          questions: [],
        };
        bucket.groupsMap.set(gKey, grp);
      }
      grp.questions.push({
        ...draftQuestion,
        group_order: q.groupMeta.childIndex ?? grp.questions.length + 1,
      });
    } else {
      bucket.questions.push(draftQuestion);
    }
  });

  const sections = Array.from(sectionsMap.values())
    .sort((a, b) => a.order_index - b.order_index)
    .map((b, sIdx) => ({
      section_type: b.section_type,
      title: b.title,
      order_index: sIdx + 1,
      duration_minutes: b.duration_minutes,
      audio_url: b.audio_url,
      questions: b.questions,
      question_groups: Array.from(b.groupsMap.values()).sort(
        (a, c) => (a.order_index || 0) - (c.order_index || 0)
      ),
    }));

  // Compute total points for pass_score default
  const totalPoints = enriched.reduce(
    (sum, item) => sum + (item.q.isExample ? 0 : Number(item.q.points ?? 5)),
    0
  );
  const derivedPassScore =
    firstMeta?.passScore !== null && firstMeta?.passScore !== undefined
      ? firstMeta.passScore
      : totalPoints > 0
        ? Math.round((totalPoints * (test.passing_score || 60)) / 100)
        : 60;

  return {
    testId: test.test_id,
    title: test.title,
    description:
      firstMeta?.setDescription ||
      'Bộ câu hỏi luyện tập gồm các phần kỹ năng tuần tự có tính giờ độc lập.',
    hsk_level: hskLevel,
    pass_score: derivedPassScore,
    passing_score: test.passing_score,
    time_limit_mins: test.time_limit_mins,
    is_published: test.is_published,
    shuffle_questions: Boolean(firstMeta?.shuffleQuestions),
    shuffle_options: Boolean(firstMeta?.shuffleOptions),
    sections:
      sections.length > 0
        ? sections
        : [
            {
              section_type: 'LISTENING' as const,
              title: 'Phần 1: Nghe hiểu (听力理解)',
              order_index: 1,
              duration_minutes: 15,
              audio_url: '',
              questions: [],
              question_groups: [],
            },
          ],
  };
}
