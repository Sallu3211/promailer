import { supabase } from '../config/db.js'

/**
 * Usage: app.post('/campaigns/:id/start', { preHandler: [authenticate, requireCredits()] }, handler)
 * The required amount is read from req.requiredCredits (set by the route handler before this runs)
 * OR pass a fixed number: requireCredits(100)
 */
export function requireCredits(fixedAmount = null) {
  return async function checkCredits(req, reply) {
    const amount = fixedAmount ?? req.requiredCredits ?? 1

    const { data, error } = await supabase
      .from('user_credits')
      .select('balance')
      .eq('user_id', req.user.id)
      .single()

    if (error || !data) {
      return reply.status(500).send({ error: 'Could not fetch credits', code: 'CREDITS_ERROR' })
    }

    if (data.balance < amount) {
      return reply.status(402).send({
        error: 'Insufficient credits',
        code: 'INSUFFICIENT_CREDITS',
        required: amount,
        available: data.balance
      })
    }

    req.creditBalance = data.balance
  }
}

/**
 * Deduct credits from user (call inside route handler after success)
 */
export async function deductCredits(userId, amount, reason) {
  const { error } = await supabase.rpc('deduct_credits', {
    p_user_id: userId,
    p_amount: amount,
    p_reason: reason
  })
  if (error) throw new Error('Failed to deduct credits: ' + error.message)
}

/**
 * Refund credits (e.g. campaign cancelled)
 */
export async function refundCredits(userId, amount, reason) {
  const { error } = await supabase.rpc('add_credits', {
    p_user_id: userId,
    p_amount: amount,
    p_reason: reason
  })
  if (error) throw new Error('Failed to refund credits: ' + error.message)
}
