import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import express from 'express'
import request from 'supertest'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import redis from '../config/redis.js'
import { createHmac } from 'node:crypto'
import { issueToken } from '../middlewares/access.js'
import userRoutes from '../routes/userRoute.js'
import doctorRoutes from '../routes/doctorRoute.js'
import adminRoutes from '../routes/adminRoute.js'
import Patient from '../models/userModel.js'
import Doctor from '../models/doctorModel.js'
import Appointment from '../models/appointmentModel.js'

const provider = vi.hoisted(() => ({ orders: { create: vi.fn() }, payments: { fetch: vi.fn() } }))
vi.mock('razorpay', () => ({ default: class { constructor() { return provider } } }))
vi.mock('../config/redis.js', () => ({ default: { isReady: true, del: vi.fn() } }))
const app = express()
app.use(express.json())
app.use('/patient', userRoutes)
app.use('/doctor', doctorRoutes)
app.use('/admin', adminRoutes)
let replica, patient, doctor
const slot = { slotDate: '17_3_2027', slotTime: '10:30 AM' }

beforeAll(async () => {
    process.env.JWT_SECRET = 'isolated-test-signing-key'
    process.env.RAZORPAY_KEY_SECRET = 'synthetic-gateway-secret'
    process.env.RAZORPAY_CURRENCY = 'INR'
    replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    await mongoose.connect(replica.getUri(), { dbName: 'p01_synthetic' })
    await Promise.all([Patient.init(), Doctor.init(), Appointment.init()])
}, 900000)
afterAll(async () => {
    await mongoose.disconnect()
    await replica?.stop()
})
beforeEach(async () => {
    await Promise.all([Patient.deleteMany({}), Doctor.deleteMany({}), Appointment.deleteMany({})])
    patient = await Patient.create({ name: 'Test Patient', email: 'patient@example.test', password: 'unused' })
    doctor = await Doctor.create({ name: 'Test Doctor', email: 'doctor@example.test', password: 'unused',
        speciality: 'General', degree: 'MD', experience: '1 year', about: 'Fixture', fee: 400, image: 'fixture', address: { city: 'Pune' }, date: 1 })
})

function post(path, role, id, body) {
    return request(app).post(path).set('Authorization', 'Bearer ' + issueToken(id, role)).send(body)
}
function book() {
    return post('/patient/book-appointment', 'patient', patient.id, { ...slot, docId: doctor.id })
}

it('reserves a slot once across concurrent calls', async () => {
    const results = await Promise.all([book(), book()])
    expect(results.map(r => r.status).sort()).toEqual([200, 409])
    expect(await Appointment.countDocuments()).toBe(1)
})

it.each(['patient', 'admin', 'doctor'])('releases slots on %s cancellation', async role => {
    await book().expect(200)
    const item = await Appointment.findOne()
    const actor = role === 'patient' ? patient.id : role === 'doctor' ? doctor.id : 'admin'
    await post('/' + role + '/cancel-appointment', role, actor, { appointmentId: item.id }).expect(200)
    const result = await post('/doctor/complete-appointment', 'doctor', doctor.id, { appointmentId: item.id })
    expect(result.body.success).toBe(false)
    await book().expect(200)
})

it('checks role, ownership and upload limits before processing', async () => {
    await book().expect(200)
    const item = await Appointment.findOne()
    await post('/doctor/complete-appointment', 'patient', patient.id, { appointmentId: item.id }).expect(403)
    await post('/patient/payment-razorpay', 'patient', new mongoose.Types.ObjectId(), { appointmentId: item.id }).expect(404)
    await request(app).post('/patient/update-profile').expect(401)
    await request(app).post('/patient/update-profile').set('token', issueToken(patient.id, 'patient'))
        .attach('image', Buffer.alloc(5 * 1024 * 1024 + 1), 'fixture.png').expect(413)
})

it('accepts only matching captured payments and supports repeated confirmations', async () => {
    await book().expect(200)
    const item = await Appointment.findOne()
    provider.orders.create.mockResolvedValue({ id: 'order_fixture' })
    await post('/patient/payment-razorpay', 'patient', patient.id, { appointmentId: item.id }).expect(200)
    const body = { razorpay_order_id: 'order_fixture', razorpay_payment_id: 'pay_fixture',
        razorpay_signature: createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update('order_fixture|pay_fixture').digest('hex') }
    const verify = () => post('/patient/verify-razorpay', 'patient', patient.id, body)
    await post('/patient/verify-razorpay', 'patient', patient.id, { ...body, razorpay_signature: 'invalid' }).expect(400)
    const payment = { id: 'pay_fixture', order_id: 'order_fixture', currency: 'INR', amount: 40000 }
    provider.payments.fetch.mockResolvedValue({ ...payment, status: 'created' })
    await verify().expect(409)
    expect((await Appointment.findById(item.id)).payment).toBe(false)
    provider.payments.fetch.mockResolvedValue({ ...payment, status: 'captured', amount: 1 })
    await verify().expect(409)
    provider.payments.fetch.mockResolvedValue({ ...payment, status: 'captured' })
    await verify().expect(200)
    await verify().expect(200)
    expect((await Appointment.findById(item.id)).checkout.paymentId).toBe('pay_fixture')
})

it('issues expiring role tokens through all three login routes', async () => {
    const password = 'synthetic-password'
    const hash = await bcrypt.hash(password, 4)
    await Patient.updateOne({ _id: patient.id }, { password: hash })
    await Doctor.updateOne({ _id: doctor.id }, { password: hash })
    process.env.ADMIN_EMAIL = 'admin@example.test'
    process.env.ADMIN_PASSWORD = password
    for (const [role, email] of [['patient', patient.email], ['doctor', doctor.email], ['admin', process.env.ADMIN_EMAIL]]) {
        const response = await request(app).post('/' + role + '/login').send({ email, password }).expect(200)
        const claims = jwt.verify(response.body.token || response.body.atoken, process.env.JWT_SECRET)
        expect(claims.role).toBe(role)
        expect(claims.exp - claims.iat).toBe(900)
        expect(JSON.stringify(claims)).not.toContain(password)
    }
})

it('retains completed slots and refreshes directory data after booking', async () => {
    await book().expect(200)
    expect(redis.del).toHaveBeenCalledWith('all_doctors')
    const item = await Appointment.findOne()
    const completion = await post('/doctor/complete-appointment', 'doctor', doctor.id, { appointmentId: item.id })
    expect(completion.body.success).toBe(true)
    await post('/patient/cancel-appointment', 'patient', patient.id, { appointmentId: item.id }).expect(409)
    const dashboard = await request(app).get('/doctor/dashboard').set('dtoken', issueToken(doctor.id, 'doctor')).expect(200)
    expect(dashboard.body.dashData).toMatchObject({ earnings: 0, patients: 1, appointments: 1 })
})

it('rolls back the doctor reservation if the patient can no longer book', async () => {
    const create = vi.spyOn(Appointment, 'create').mockRejectedValueOnce(new Error('Synthetic write failure'))
    try {
        await book().expect(500)
        expect(await Appointment.countDocuments()).toBe(0)
        expect((await Doctor.findById(doctor.id)).slots_booked[slot.slotDate]).toBeUndefined()
    } finally {
        create.mockRestore()
    }
    await book().expect(200)
})
