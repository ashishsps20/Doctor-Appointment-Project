import mongoose from 'mongoose'
import Doctor from '../models/doctorModel.js'
import Patient from '../models/userModel.js'
import Appointment from '../models/appointmentModel.js'
import { invalidateDirectory } from '../config/directory.js'

function reject(status, message) {
    throw Object.assign(new Error(message), { status })
}

// Older browsers stored both 12-hour and 24-hour clock strings.
function minuteOfDay(value) {
    if (typeof value !== 'string') return null
    const match = value.trim().match(/^(\d{1,2}):(00|30)\s*(AM|PM)?$/i)
    if (!match) return null
    let hour = Number(match[1])
    if (match[3]) {
        if (hour < 1 || hour > 12) return null
        hour = hour % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0)
    }
    return hour < 24 ? hour * 60 + Number(match[2]) : null
}

function fail(res, error) {
    return res.status(error.status || 500).json({ success: false, message: error.status ? error.message : 'Appointment update failed' })
}

export async function bookAppointment(req, res) {
    const { docId, slotDate, slotTime } = req.body || {}
    const userId = req.identity.id
    const minute = minuteOfDay(slotTime)
    if (!mongoose.isObjectIdOrHexString(docId) || typeof slotDate !== 'string' ||
        !/^([1-9]|[12]\d|3[01])_([1-9]|1[0-2])_\d{4}$/.test(slotDate) || minute === null) {
        return res.status(400).json({ success: false, message: 'Invalid doctor or slot' })
    }
    try {
        await mongoose.connection.transaction(async session => {
            const doctor = await Doctor.findById(docId).select('-password').session(session).lean()
            if (!doctor?.available) reject(409, 'Doctor not available')
            const occupied = doctor.slots_booked?.[slotDate] || []
            if (occupied.some(time => minuteOfDay(time) === minute)) reject(409, 'Slot not available')
            // Consult appointments as well while older slot maps can be incomplete.
            const existing = await Appointment.find({ docId, slotDate, cancelled: { $ne: true } }, 'slotTime').session(session)
            if (existing.some(item => minuteOfDay(item.slotTime) === minute)) reject(409, 'Slot not available')
            const patient = await Patient.findById(userId).select('-password').session(session).lean()
            if (!patient) reject(404, 'Patient not found')
            await Doctor.updateOne({ _id: docId }, { $push: { ['slots_booked.' + slotDate]: slotTime } }, { session })
            delete doctor.slots_booked
            await Appointment.create([{ userId, docId, slotDate, slotTime, userData: patient,
                docData: doctor, amount: doctor.fee, date: Date.now() }], { session })
        })
        await invalidateDirectory()
        res.json({ success: true, message: 'Appointment Booked' })
    } catch (error) {
        fail(res, error)
    }
}

export async function cancelAppointment(req, res) {
    const { appointmentId } = req.body || {}
    if (!mongoose.isObjectIdOrHexString(appointmentId)) return res.status(400).json({ success: false, message: 'Invalid appointment' })
    const filter = { _id: appointmentId }
    if (req.identity.role === 'patient') filter.userId = req.identity.id
    if (req.identity.role === 'doctor') filter.docId = req.identity.id
    try {
        await mongoose.connection.transaction(async session => {
            const item = await Appointment.findOne(filter).session(session)
            if (!item) reject(404, 'Appointment not found')
            if (item.cancelled) return
            if (item.isCompleted) reject(409, 'Appointment already completed')
            item.cancelled = true
            await item.save({ session })
            if (/^\d{1,2}_\d{1,2}_\d{4}$/.test(item.slotDate)) {
                await Doctor.updateOne({ _id: item.docId }, { $pull: { ['slots_booked.' + item.slotDate]: item.slotTime } }, { session })
            }
        })
        await invalidateDirectory()
        res.json({ success: true, message: 'Appointment Cancelled' })
    } catch (error) {
        fail(res, error)
    }
}
