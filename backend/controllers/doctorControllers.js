import redisClient from '../config/redis.js';
import mongoose from 'mongoose'
import doctorModel from '../models/doctorModel.js'
import appointmentModel from '../models/appointmentModel.js'
import bcrypt from 'bcrypt'
import { issueToken } from '../middlewares/access.js'
import { cancelAppointment } from './booking.js'
import { invalidateDirectory } from '../config/directory.js'

export const changeAvailability = async (req, res) => {
    try {
        const { docId } = req.body
        if (!docId) {
            return res.status(400).json({ success: false, message: 'Doctor id is required' })
        }
        if (!mongoose.Types.ObjectId.isValid(docId)) {
            return res.status(400).json({ success: false, message: 'Invalid doctor id' })
        }
        const docData = await doctorModel.findById(docId)
        if (!docData) {
            return res.status(404).json({ success: false, message: 'Doctor not found' })
        }
        // 1. Update in MongoDB
        await doctorModel.findByIdAndUpdate(docId, { available: !docData.available })
        // 🌟 2. CACHE INVALIDATION (THE FIX) 🌟
        // Purani list Redis se delete kar do. Agli baar 'doctorsList' API khud naya data laakar Redis mein daal degi.
        await invalidateDirectory()
        
        res.status(200).json({ success: true, message: "Doctor availability changed successfully" })
    }
    catch (error) {
        console.error('Change availability error:', error?.message || error)
        res.status(500).json({ success: false, message: "Internal Server Error" })
    }
}

export const doctorsList = async (req, res) => {
    try {
        if (redisClient.isReady) {
            try {
                const cached = await redisClient.get('all_doctors')
                if (cached) return res.json({ success: true, doctors: JSON.parse(cached) })
            } catch {
                console.warn('Doctor directory cache read failed')
            }
        }
        const doctors = await doctorModel.find().select('-password -email').sort({ date: -1 })
        if (redisClient.isReady) {
            try {
                await redisClient.setEx('all_doctors', 3600, JSON.stringify(doctors))
            } catch {
                console.warn('Doctor directory cache write failed')
            }
        }
        res.status(200).json({ success: true, doctors })
    } catch (error) {
        console.error('Get doctors list error:', error?.message || error)
        res.status(500).json({ success: false, message: "Internal Server Error" })
    }
}

// API for doctor Login
export const loginDoctor = async (req, res) => {

    try {

        const { email, password } = req.body || {}
        if (typeof email !== 'string' || typeof password !== 'string') return res.status(400).json({ success: false, message: 'Invalid login details' })
        const doctor = await doctorModel.findOne({ email })

        if (!doctor) {
            return res.json({ success: false, message: 'Invalid credentials' })
        }

        const isMatch = await bcrypt.compare(password, doctor.password)
        if (isMatch) {
            const token = issueToken(doctor._id, 'doctor')
            res.json({ success: true, token })
        } else {
            res.json({ success: false, message: 'Invalid credentials' })
        }

    } catch (error) {
        console.error('Login error:', error?.message || error)
        res.json({ success: false, message: error.message })
    }
}

// API to get doctor appointments for doctor panel
export const appointmentsDoctor = async (req, res) => {
    try {
        const docId = req.identity.id
        const appointments = await appointmentModel.find({ docId })
        res.json({ success: true, appointments })

    } catch (error) {
        console.error(error?.message || error)
        res.json({ success: false, message: error.message })
    }
}

// API to mark appointment as completed for doctor panel
export const appointmentComplete = async (req, res) => {
    try {
        if (!mongoose.isObjectIdOrHexString(req.body?.appointmentId)) {
            return res.status(400).json({ success: false, message: 'Invalid appointment' })
        }
        const updated = await appointmentModel.findOneAndUpdate(
            { _id: req.body.appointmentId, docId: req.identity.id, cancelled: false },
            { isCompleted: true }
        )
        if (updated) {
            return res.json({ success: true, message: 'Appointment Completed' })
        } else {
            return res.json({ success: false, message: 'Mark failed' })
        }

    } catch (error) {
        console.error(error?.message || error)
        res.json({ success: false, message: error.message })
    }
}

// API to Cancel appointment for doctor panel
export { cancelAppointment as appointmentCancel }

export const doctorDashboard = async (req, res) => {

    try {
        const docId = req.identity.id

        const appointments = await appointmentModel.find({ docId })

        const earnings = appointments.reduce((sum, item) =>
            item.payment && item.checkout?.paymentId ? sum + item.amount : sum, 0)
        const patients = new Set(appointments.map(item => item.userId))
        const dashData = {
            earnings,
            appointments: appointments.length,
            patients: patients.size,
            latestAppointments: appointments.reverse().slice(0, 5)
        }

        res.json({ success: true, dashData })

    } catch (error) {
        console.error(error?.message || error)
        res.json({ success: false, message: error.message })
    }
}

// API  to get doctor profile for Doctor panel
export const doctorProfile = async (req, res) => {
    try {

        const docId = req.identity.id
        const profileData = await doctorModel.findById(docId).select('-password')
        res.json({ success: true, profileData })

    } catch (error) {
        console.error(error?.message || error)
        res.json({ success: false, message: error.message })
    }
}

// API to update doctor profile data from Doctor panel
export const updateDoctorProfile = async (req, res) => {

    try {

        const docId = req.identity.id
        const { fee, address, available } = req.body

        await doctorModel.findByIdAndUpdate(docId, { fee, address, available })
        await invalidateDirectory()
        res.json({ success: true, message: 'Profile updated successfully' })

    } catch (error) {
        console.error(error?.message || error)
        res.json({ success: false, message: error.message })
    }
}