import mongoose from 'mongoose'

export const CROCKFORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const accessCodeSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'redeemed', 'revoked', 'expired'],
      default: 'active',
      index: true,
    },
    batchLabel: {
      type: String,
      default: 'General Trial',
      trim: true,
      index: true,
    },
    redeemedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    redeemedByEmail: {
      type: String,
      default: null,
    },
    redeemedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
)

accessCodeSchema.index({ status: 1, expiresAt: 1 })
accessCodeSchema.index({ createdAt: -1 })

const AccessCode = mongoose.model('AccessCode', accessCodeSchema)
export default AccessCode
