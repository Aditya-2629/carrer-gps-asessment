import express from 'express'
import multer from 'multer'
import {
  getKnowledgeBase,
  updateKnowledgeBase,
  resetKnowledgeBase,
  uploadRAGDocument,
  listRAGDocuments,
  getRAGDocumentDetail,
  toggleRAGDocument,
  deleteRAGDocument,
  testRAGQuery,
} from '../controllers/knowledgeBaseController.js'
import { adminGuard } from '../utils/adminAuth.js'
import { wrapRouter } from '../utils/asyncHandler.js' // Round17 async-crash class: har handler surakshit
import { sanitizeMultipartBody } from '../utils/sanitizeMongoInputs.js' // Round18 multipart sanitizer bypass band

const router = express.Router()
wrapRouter(router) // Round17: async throw = honest 500, poora process crash nahi

// Protect ALL Knowledge Base & RAG endpoints
router.use(adminGuard)

// Multer in-memory storage for PDF, DOCX, TXT, MD document uploads (Max 15MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 10, parts: 15, fieldSize: 64 * 1024 },
})

// Baseline KB endpoints
router.get('/', getKnowledgeBase)
router.post('/', updateKnowledgeBase)
router.put('/', updateKnowledgeBase)
router.post('/reset', resetKnowledgeBase)

// RAG Document Ingestion & Management endpoints
router.post('/upload', upload.single('document'), sanitizeMultipartBody, uploadRAGDocument)
router.get('/documents', listRAGDocuments)
router.get('/documents/:id', getRAGDocumentDetail)
router.patch('/documents/:id/toggle', toggleRAGDocument)
router.delete('/documents/:id', deleteRAGDocument)

// RAG Semantic Vector Retrieval Test endpoint
router.post('/rag-test', testRAGQuery)

export default router
