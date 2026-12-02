import React, { useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { practiceAdminApi } from './practice-admin.api';
import { CollectionForm } from '../../../components/practice-admin/CollectionForm';
import { GlassCard } from '../../../components/ui';
import { appNotice } from '../../../lib/dialog';
import { extractErrorMessage } from './practice-admin.utils';
import { PracticeCategory } from './practice-admin.types';

export const PracticeCollectionCreatePage: React.FC = () => {
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Parse query params từ window.location.hash, ví dụ: #/admin/practice/new?levelCode=HSK1&category=WORKBOOK_LESSON&code=HSK1-WORKBOOK-L05&orderIndex=5
  const initialValues = useMemo(() => {
    try {
      const hash = window.location.hash;
      const qIndex = hash.indexOf('?');
      if (qIndex === -1) return { levelCode: 'HSK1' };

      const params = new URLSearchParams(hash.substring(qIndex + 1));
      const levelCode = params.get('levelCode') || 'HSK1';
      const category = (params.get('category') as PracticeCategory) || 'WORKBOOK_LESSON';
      const code = params.get('code') || '';
      const orderIndexStr = params.get('orderIndex');
      const orderIndex = orderIndexStr ? parseInt(orderIndexStr, 10) : undefined;
      const lessonNumber = params.get('lessonNumber');

      let titleVi = params.get('titleVi') || '';
      let titleZh = params.get('titleZh') || '';
      if (!titleVi && lessonNumber) {
        titleVi = `Bài ${lessonNumber.padStart(2, '0')}`;
      }
      if (!titleZh && lessonNumber) {
        titleZh = `第${lessonNumber}课`;
      }

      return {
        levelCode,
        category,
        code,
        orderIndex,
        titleVi,
        titleZh,
      };
    } catch {
      return { levelCode: 'HSK1' };
    }
  }, []);

  const handleSubmit = async (values: any) => {
    try {
      setIsSubmitting(true);
      const res = await practiceAdminApi.createCollection(values);
      appNotice('Đã tạo bản nháp và khởi tạo Version 1. Hãy thêm phần bài tập đầu tiên.', 'success');

      // Chuyển thẳng tới trang soạn thảo phiên bản vừa tạo
      const versionId = res.initialVersion?.id;
      if (versionId) {
        window.location.hash = `#/admin/practice/versions/${versionId}/edit?start=1`;
      } else {
        window.location.hash = `#/admin/practice/${res.collection.id}`;
      }
    } catch (err: any) {
      const error = extractErrorMessage(err);
      appNotice(error.message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] min-w-0 px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <div className="flex items-center gap-4">
        <a
          href="#/admin/practice"
          className="rounded-2xl border border-slate-200 bg-white/70 p-2.5 text-slate-600 shadow-sm transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
        </a>
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-slate-50">
            Tạo bộ đề / Bài luyện tập mới
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Khởi tạo bài học mới cho Sách bài tập hoặc bộ đề thi thử HSK
          </p>
        </div>
      </div>

      <GlassCard className="p-6 sm:p-8">
        <CollectionForm
          initialValues={initialValues}
          isSubmitting={isSubmitting}
          onSubmit={handleSubmit}
          onCancel={() => {
            window.location.hash = '#/admin/practice';
          }}
        />
      </GlassCard>
    </div>
  );
};
