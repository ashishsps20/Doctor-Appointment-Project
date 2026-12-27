import assert from 'node:assert/strict'

const base = process.env.SMOKE_API_URL || 'http://127.0.0.1:4000'
const password = process.env.DEMO_PASSWORD
assert.ok(password, 'Set DEMO_PASSWORD for the local fixture accounts')

async function api(path, method = 'GET', body, token) {
    const headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = 'Bearer ' + token
    const response = await fetch(base + path, { method, headers, body: JSON.stringify(body) })
    const data = await response.json()
    assert.ok(response.ok && data.success, method + ' ' + path + ' failed: ' + (data.message || response.status))
    return data
}

const doctor = await api('/api/doctor/login', 'POST', { email: 'doctor@example.test', password })
const visits = () => api('/api/doctor/appointments', 'GET', undefined, doctor.token)
const existing = (await visits()).appointments
if (process.argv[2]) {
    assert.ok(existing.some(visit => visit._id === process.argv[2]), 'Booking must survive restart')
} else {
    const patient = await api('/api/user/login', 'POST', { email: 'patient@example.test', password })
    const profile = await api('/api/doctor/profile', 'GET', undefined, doctor.token)
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    const slotDate = [tomorrow.getDate(), tomorrow.getMonth() + 1, tomorrow.getFullYear()].join('_')
    const slotTime = ['10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM', '12:00 PM', '12:30 PM']
        .find(time => !existing.some(v => !v.cancelled && v.slotDate === slotDate && v.slotTime === time))
    assert.ok(slotTime, 'Smoke test needs a free demo morning slot tomorrow')
    await api('/api/user/book-appointment', 'POST', { docId: profile.profileData._id, slotDate, slotTime }, patient.token)
    const visit = (await visits()).appointments.find(v => !v.cancelled && v.slotDate === slotDate && v.slotTime === slotTime)
    assert.ok(visit && visit.userData.email === 'patient@example.test', 'Doctor must see the patient booking')
    console.log(visit._id)
}
