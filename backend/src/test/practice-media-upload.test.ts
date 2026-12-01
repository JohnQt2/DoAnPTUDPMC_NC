import http from 'http';
import assert from 'assert';
import path from 'path';
import fs from 'fs';
import { signAccessToken } from '../shared/utils/crypto';
import { setupIsolatedTestDb } from './helpers/isolated-test-db';

export async function runPracticeMediaUploadTests() {
  console.log('🧪 Starting Practice Media Upload Integration Tests...\n');

  const { cleanup } = setupIsolatedTestDb('media-upload');
  const { app } = await import('../app');
  const { prisma } = await import('../shared/database/prisma.client');

  let server: http.Server | null = null;
  const createdMediaAssetIds: number[] = [];
  const createdTestFilePaths: string[] = [];

  // PNG magic bytes
  const validPngBuffer = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
    0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
    0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
  ]);

  try {
    server = http.createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, resolve));
    const address = server.address();
    assert(address && typeof address !== 'string');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // Helper for multipart/form-data upload using fetch and FormData
    const uploadRequest = async (
      token: string | null,
      fields: Record<string, string>,
      fileData?: { name: string; buffer: Buffer; type: string }
    ) => {
      const boundary = `----WebKitFormBoundary${Date.now().toString(16)}`;
      const chunks: Buffer[] = [];

      // Add fields
      for (const [key, val] of Object.entries(fields)) {
        chunks.push(
          Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${val}\r\n`
          )
        );
      }

      // Add file
      if (fileData) {
        chunks.push(
          Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileData.name}"\r\nContent-Type: ${fileData.type}\r\n\r\n`
          )
        );
        chunks.push(fileData.buffer);
        chunks.push(Buffer.from('\r\n'));
      }

      chunks.push(Buffer.from(`--${boundary}--\r\n`));
      const bodyBuffer = Buffer.concat(chunks);

      const headers: Record<string, string> = {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': String(bodyBuffer.length),
      };

      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(`${baseUrl}/api/v1/practice/admin/media/images`, {
        method: 'POST',
        headers,
        body: bodyBuffer,
      });

      const body: any = await res.json().catch(() => null);
      return { status: res.status, body };
    };

    // Setup users
    const studentUser = await prisma.users.upsert({
      where: { email: 'student_upload_test@chinaeasy.test' },
      create: {
        email: 'student_upload_test@chinaeasy.test',
        display_name: 'Student Upload Tester',
        role: 'STUDENT',
        status: 'ACTIVE',
      },
      update: { role: 'STUDENT', status: 'ACTIVE' },
    });

    const editor1 = await prisma.users.upsert({
      where: { email: 'editor1_upload_test@chinaeasy.test' },
      create: {
        email: 'editor1_upload_test@chinaeasy.test',
        display_name: 'Editor 1 Upload Tester',
        role: 'CONTENT_EDITOR',
        status: 'ACTIVE',
      },
      update: { role: 'CONTENT_EDITOR', status: 'ACTIVE' },
    });

    const editor2 = await prisma.users.upsert({
      where: { email: 'editor2_upload_test@chinaeasy.test' },
      create: {
        email: 'editor2_upload_test@chinaeasy.test',
        display_name: 'Editor 2 Upload Tester',
        role: 'CONTENT_EDITOR',
        status: 'ACTIVE',
      },
      update: { role: 'CONTENT_EDITOR', status: 'ACTIVE' },
    });

    const adminUser = await prisma.users.upsert({
      where: { email: 'admin_upload_test@chinaeasy.test' },
      create: {
        email: 'admin_upload_test@chinaeasy.test',
        display_name: 'Admin Upload Tester',
        role: 'ADMIN',
        status: 'ACTIVE',
      },
      update: { role: 'ADMIN', status: 'ACTIVE' },
    });

    const studentToken = signAccessToken({ userId: studentUser.user_id, role: studentUser.role, email: studentUser.email });
    const editor1Token = signAccessToken({ userId: editor1.user_id, role: editor1.role, email: editor1.email });
    const editor2Token = signAccessToken({ userId: editor2.user_id, role: editor2.role, email: editor2.email });
    const adminToken = signAccessToken({ userId: adminUser.user_id, role: adminUser.role, email: adminUser.email });

    // Setup Test Collection and Versions
    const testLevel = await prisma.practiceLevel.findFirst({ where: { code: 'HSK1' } });
    assert(testLevel, 'Level HSK1 must exist');

    const testCollection = await prisma.practiceCollection.create({
      data: {
        levelId: testLevel.id,
        code: `TEST-MEDIA-COL-${Date.now()}`,
        category: 'WORKBOOK_LESSON',
        titleZh: '测试媒体上传',
        titleVi: 'Kiểm tra upload media',
        createdById: editor1.user_id,
        updatedById: editor1.user_id,
        assignedEditorId: editor1.user_id,
        status: 'DRAFT',
      },
    });

    // Version 1: DRAFT owned by Editor 1
    const draftVersion = await prisma.practiceCollectionVersion.create({
      data: {
        collectionId: testCollection.id,
        versionNumber: 1,
        status: 'DRAFT',
        changeSummary: 'Draft for upload test',
        createdById: editor1.user_id,
        updatedById: editor1.user_id,
      },
    });

    // Version 2: PUBLISHED (Immutable)
    const publishedVersion = await prisma.practiceCollectionVersion.create({
      data: {
        collectionId: testCollection.id,
        versionNumber: 2,
        status: 'PUBLISHED',
        changeSummary: 'Published immutable version',
        createdById: editor1.user_id,
        updatedById: editor1.user_id,
        publishedAt: new Date(),
      },
    });

    // Test 1: Unauthenticated -> 401
    {
      const res = await uploadRequest(null, {
        collectionId: String(testCollection.id),
        versionId: String(draftVersion.id),
      }, { name: 'test.png', buffer: validPngBuffer, type: 'image/png' });
      assert.strictEqual(res.status, 401, 'Unauthenticated request must return 401');
      console.log('✅ 1. Unauthenticated request rejected with 401');
    }

    // Test 2: STUDENT role -> 403
    {
      const res = await uploadRequest(studentToken, {
        collectionId: String(testCollection.id),
        versionId: String(draftVersion.id),
      }, { name: 'test.png', buffer: validPngBuffer, type: 'image/png' });
      assert.strictEqual(res.status, 403, 'Student role must return 403');
      console.log('✅ 2. STUDENT role rejected with 403');
    }

    // Test 3: Other Editor (Editor 2) who is not creator or assigned -> 403
    {
      const res = await uploadRequest(editor2Token, {
        collectionId: String(testCollection.id),
        versionId: String(draftVersion.id),
      }, { name: 'test.png', buffer: validPngBuffer, type: 'image/png' });
      assert.strictEqual(res.status, 403, 'Non-owner editor must return 403');
      console.log('✅ 3. Non-owner editor rejected with 403');
    }

    // Test 4: Published version -> 409 Conflict (VERSION_IMMUTABLE)
    {
      const res = await uploadRequest(editor1Token, {
        collectionId: String(testCollection.id),
        versionId: String(publishedVersion.id),
      }, { name: 'test.png', buffer: validPngBuffer, type: 'image/png' });
      assert.strictEqual(res.status, 409, 'Upload to PUBLISHED version must return 409');
      console.log('✅ 4. Upload to PUBLISHED version rejected with 409');
    }

    // Test 5: Empty file -> 400
    {
      const res = await uploadRequest(editor1Token, {
        collectionId: String(testCollection.id),
        versionId: String(draftVersion.id),
      }, { name: 'empty.png', buffer: Buffer.alloc(0), type: 'image/png' });
      assert.strictEqual(res.status, 400, 'Empty file must return 400');
      console.log('✅ 5. Empty file rejected with 400');
    }

    // Test 6: File > 5 MiB -> 400 or 413
    {
      const largeBuffer = Buffer.alloc(5 * 1024 * 1024 + 1024);
      const res = await uploadRequest(editor1Token, {
        collectionId: String(testCollection.id),
        versionId: String(draftVersion.id),
      }, { name: 'large.png', buffer: largeBuffer, type: 'image/png' });
      assert(res.status === 400 || res.status === 413, 'File > 5MB must be rejected');
      console.log('✅ 6. File > 5MB rejected');
    }

    // Test 7: SVG file rejected -> 400
    {
      const svgBuffer = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>');
      const res = await uploadRequest(editor1Token, {
        collectionId: String(testCollection.id),
        versionId: String(draftVersion.id),
      }, { name: 'image.svg', buffer: svgBuffer, type: 'image/svg+xml' });
      assert.strictEqual(res.status, 400, 'SVG file must be rejected');
      console.log('✅ 7. SVG file rejected with 400');
    }

    // Test 8: Fake MIME type (text file disguised as image/png) -> 400
    {
      const fakeBuffer = Buffer.from('Hello world this is not an image');
      const res = await uploadRequest(editor1Token, {
        collectionId: String(testCollection.id),
        versionId: String(draftVersion.id),
      }, { name: 'fake.png', buffer: fakeBuffer, type: 'image/png' });
      assert.strictEqual(res.status, 400, 'Fake image must be rejected by magic bytes');
      console.log('✅ 8. Fake MIME rejected by magic bytes');
    }

    // Test 9: Valid PNG upload by assigned Editor 1 -> 201 Created
    let uploadedUrl = '';
    {
      const res = await uploadRequest(editor1Token, {
        collectionId: String(testCollection.id),
        versionId: String(draftVersion.id),
        purpose: 'IMAGE_CHOICE',
      }, { name: 'valid_test.png', buffer: validPngBuffer, type: 'image/png' });

      assert.strictEqual(res.status, 201, 'Valid PNG upload must return 201');
      assert(res.body.success, 'Response must have success: true');
      assert(res.body.data.url, 'Response must contain public URL');
      assert.strictEqual(res.body.data.mimeType, 'image/png');
      assert(res.body.data.fileName.endsWith('.png'));
      assert(!res.body.data.storagePath, 'Response must not leak storagePath');
      assert(!res.body.data.absolutePath, 'Response must not leak absolutePath');

      uploadedUrl = res.body.data.url;
      createdMediaAssetIds.push(res.body.data.id);
      console.log('✅ 9. Assigned Editor 1 upload valid PNG succeeded (201)');
    }

    // Test 10: Path traversal in original filename is sanitized
    {
      const res = await uploadRequest(editor1Token, {
        collectionId: String(testCollection.id),
        versionId: String(draftVersion.id),
      }, { name: '../../../../evil.png', buffer: validPngBuffer, type: 'image/png' });

      assert.strictEqual(res.status, 201);
      assert(!res.body.data.fileName.includes('..'), 'Stored filename must not contain traversal');
      createdMediaAssetIds.push(res.body.data.id);
      console.log('✅ 10. Path traversal filename safely sanitized to UUID');
    }

    // Test 11: ADMIN upload into DRAFT -> 201
    {
      const res = await uploadRequest(adminToken, {
        collectionId: String(testCollection.id),
        versionId: String(draftVersion.id),
      }, { name: 'admin_test.png', buffer: validPngBuffer, type: 'image/png' });

      assert.strictEqual(res.status, 201, 'Admin upload to draft must succeed');
      createdMediaAssetIds.push(res.body.data.id);
      console.log('✅ 11. ADMIN upload to draft succeeded (201)');
    }

    // Test 12: PracticeMediaAsset record created in DB
    {
      const asset = await prisma.practiceMediaAsset.findUnique({
        where: { id: createdMediaAssetIds[0] },
      });
      assert(asset, 'PracticeMediaAsset record must exist in DB');
      assert.strictEqual(asset.type, 'IMAGE');
      assert.strictEqual(asset.mimeType, 'image/png');
      assert(asset.checksum, 'SHA-256 checksum must be saved');
      console.log('✅ 12. PracticeMediaAsset recorded with SHA-256 checksum');
    }

    // Test 13: Static URL returns HTTP 200
    {
      const staticRes = await fetch(`${baseUrl}${uploadedUrl}`);
      assert.strictEqual(staticRes.status, 200, 'Static media URL must return HTTP 200');
      const staticBuffer = Buffer.from(await staticRes.arrayBuffer());
      assert.strictEqual(staticBuffer.length, validPngBuffer.length);
      console.log('✅ 13. Static media route serves uploaded file with HTTP 200');
    }

    console.log('\n🎉 All 13 Practice Media Upload criteria passed!\n');
  } finally {
    // Cleanup created test records & test collection
    if (createdMediaAssetIds.length > 0) {
      await prisma.practiceMediaAsset.deleteMany({
        where: { id: { in: createdMediaAssetIds } },
      }).catch(() => {});
    }

    await prisma.practiceCollectionVersion.deleteMany({
      where: { changeSummary: { in: ['Draft for upload test', 'Published immutable version'] } },
    }).catch(() => {});

    await prisma.practiceCollection.deleteMany({
      where: { code: { startsWith: 'TEST-MEDIA-COL-' } },
    }).catch(() => {});

    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await cleanup(prisma);
  }
}

if (require.main === module) {
  runPracticeMediaUploadTests()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Test failed:', err);
      process.exit(1);
    });
}
