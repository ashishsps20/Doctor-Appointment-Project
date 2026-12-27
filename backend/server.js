import express from 'express'
import cors from 'cors'
import 'dotenv/config'
import { connectRedis } from './config/redis.js'
import { validateEnvironment } from './config/environment.js'
import mongoose from 'mongoose'
import connectDB from './config/mongoose.js'
import connectCloudinary from './config/cloudinary.js'
import adminRouter from './routes/adminRoute.js'
import doctorRouter from './routes/doctorRoute.js'
import userRouter from './routes/userRoute.js'
import aiRouter from './routes/aiRoute.js'
import chatbotRouter from './routes/chatbotRoute.js' // (new feature added in the project)



//  app configuration
const app = express();
const port = validateEnvironment(process.env)
await connectDB()
void connectRedis()
await connectCloudinary()

// middlewares
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());

// api endpoints

app.use('/api/admin', adminRouter)
app.use('/api/doctor', doctorRouter)
app.use('/api/user', userRouter)
app.use('/api/ai', aiRouter) // (new feature added in the project)
app.use('/api/chat', chatbotRouter) // (new feature added in the project)
app.get('/',(req,res)=>{
    res.status(200).json({ success: true, message: "API working" })
})
app.get('/health', (req, res) => {
    const ready = mongoose.connection.readyState === 1
    res.status(ready ? 200 : 503).json({ ready })
})
app.listen(port, () => console.log('API listening on port', port))
