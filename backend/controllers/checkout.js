import mongoose from 'mongoose'
import Razorpay from 'razorpay'
import utils from 'razorpay/dist/utils/razorpay-utils.js'
import Appointment from '../models/appointmentModel.js'

function gateway() {
    return new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET })
}

export async function paymentRazorpay(req, res) {
    const { appointmentId } = req.body || {}
    if (!mongoose.isObjectIdOrHexString(appointmentId)) return res.status(400).json({ success: false, message: 'Invalid appointment' })
    const filter = { _id: appointmentId, userId: req.identity.id, cancelled: false, payment: false, isCompleted: false }
    try {
        let item = await Appointment.findOne(filter)
        if (!item) return res.status(404).json({ success: false, message: 'No payable appointment found' })
        if (!item.checkout?.orderId) {
            const amount = Math.round(item.amount * 100)
            if (!Number.isSafeInteger(amount) || amount <= 0) {
                return res.status(400).json({ success: false, message: 'Invalid appointment fee' })
            }
            const currency = process.env.RAZORPAY_CURRENCY || 'INR'
            const order = await gateway().orders.create({ amount, currency, receipt: appointmentId })
            // Only return the winning stored order, including on simultaneous checkout requests.
            await Appointment.updateOne({ ...filter, 'checkout.orderId': { $exists: false } },
                { $set: { checkout: { orderId: order.id, amount, currency } } })
            item = await Appointment.findOne(filter)
        }
        if (!item?.checkout?.orderId) return res.status(409).json({ success: false, message: 'Appointment has changed' })
        const { orderId, amount, currency } = item.checkout
        res.json({ success: true, order: { id: orderId, amount, currency, receipt: appointmentId } })
    } catch {
        res.status(502).json({ success: false, message: 'Could not prepare checkout' })
    }
}

export async function verifyRazorpay(req, res) {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {}
    if (![orderId, paymentId, signature].every(value => typeof value === 'string' && value.length > 0)) {
        return res.status(400).json({ success: false, message: 'Missing checkout details' })
    }
    try {
        const item = await Appointment.findOne({ userId: req.identity.id, 'checkout.orderId': orderId })
        if (!item) return res.status(404).json({ success: false, message: 'Order not found' })
        if (!utils.validatePaymentVerification({ order_id: item.checkout.orderId, payment_id: paymentId }, signature, process.env.RAZORPAY_KEY_SECRET)) {
            return res.status(400).json({ success: false, message: 'Invalid checkout signature' })
        }
        const captured = await gateway().payments.fetch(paymentId)
        if (captured.status !== 'captured' || captured.id !== paymentId || captured.order_id !== orderId ||
            Number(captured.amount) !== item.checkout.amount || captured.currency !== item.checkout.currency) {
            return res.status(409).json({ success: false, message: 'Capture could not be confirmed' })
        }
        const result = await Appointment.updateOne({ _id: item._id, 'checkout.orderId': orderId,
            $or: [{ payment: false }, { 'checkout.paymentId': paymentId }] },
            { $set: { payment: true, 'checkout.paymentId': paymentId } })
        if (!result.matchedCount) return res.status(409).json({ success: false, message: 'Payment requires review' })
        res.json({ success: true, message: 'Payment confirmed' })
    } catch {
        res.status(502).json({ success: false, message: 'Unable to verify payment' })
    }
}
