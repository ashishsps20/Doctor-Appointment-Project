import 'dotenv/config'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import Doctor from '../models/doctorModel.js'
import Patient from '../models/userModel.js'
import connectDB from '../config/mongoose.js'

const { MONGOOSE_URI, MONGO_DB_NAME, DEMO_PASSWORD } = process.env
if (MONGO_DB_NAME !== 'healthcare_local' || !/^mongodb:\/\/(mongo|localhost|127\.0\.0\.1):\d+\//.test(MONGOOSE_URI || '') || !DEMO_PASSWORD) {
    throw new Error('Seed requires a local MongoDB URI, healthcare_local database and DEMO_PASSWORD')
}
try {
    await connectDB()
    const password = await bcrypt.hash(DEMO_PASSWORD, 10)
    await Patient.updateOne({ email: 'patient@example.test' },
        { $setOnInsert: { name: 'Demo Patient', password } }, { upsert: true, runValidators: true })
    await Doctor.updateOne({ email: 'doctor@example.test' }, { $setOnInsert: {
        name: 'Demo Doctor', password, speciality: 'General Physician', degree: 'MD', experience: '5 years',
        about: 'Synthetic local booking fixture', available: true, fee: 400,
        image: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E',
        address: { line1: 'Demo clinic', line2: 'Pune' }, date: Date.now()
    } }, { upsert: true, runValidators: true })
    console.log('Local patient and doctor fixtures ready.')
} finally {
    await mongoose.disconnect()
}
