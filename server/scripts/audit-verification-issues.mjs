/**
 * Audit lỗi kiểm chứng của các bản tóm tắt fulltext đã lưu trong DB:
 * lỗi nào writer hay mắc, tốn bao nhiêu vòng sửa, bao nhiêu trích nguyên văn lệch.
 * Chạy: npm --prefix server run audit:verification
 */
import mongoose from 'mongoose';
import { Summary } from '../src/models/Summary.js';
import { summarizeVerificationIssues } from '../src/services/ai/verificationAudit.js';

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('Thiếu MONGO_URI (chạy qua npm script với --env-file=../.env).');
  process.exit(2);
}

await mongoose.connect(uri);
try {
  const summaries = await Summary.find({ basedOn: 'fulltext' })
    .select('content.verification promptVersion')
    .lean();
  const report = summarizeVerificationIssues(summaries);
  console.log(JSON.stringify(report, null, 2));
} finally {
  await mongoose.disconnect();
}
