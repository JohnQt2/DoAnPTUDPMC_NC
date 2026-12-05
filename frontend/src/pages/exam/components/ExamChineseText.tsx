import React from 'react';

export const EXAM_CHINESE_FONT_FAMILY =
  '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans", "Be Vietnam Pro", sans-serif';

export const EXAM_CHINESE_FONT_STYLE: React.CSSProperties = {
  fontFamily: EXAM_CHINESE_FONT_FAMILY,
};

export interface ExamChineseTextProps {
  text?: string | null;
  className?: string;
  as?: 'p' | 'span' | 'div';
}

/**
 * Component hiển thị đồng nhất nội dung Tiếng Trung (chữ Hán giản thể, Pinyin thanh điệu,
 * hội thoại xuống dòng \n) giữa Biên tập viên, Demo Preview, Phòng thi và Xem lại kết quả.
 */
export const ExamChineseText: React.FC<ExamChineseTextProps> = ({
  text,
  className = '',
  as = 'div',
}) => {
  if (text === null || text === undefined) return null;
  const normalized = String(text).replace(/\r\n/g, '\n');
  if (!normalized.trim()) return null;

  const Tag = as;
  return (
    <Tag
      lang="zh-CN"
      style={EXAM_CHINESE_FONT_STYLE}
      className={`whitespace-pre-line break-words leading-[1.75] ${className}`.trim()}
    >
      {normalized}
    </Tag>
  );
};

export default ExamChineseText;
