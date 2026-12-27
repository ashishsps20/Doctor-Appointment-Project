import mongoose from "mongoose";

const connectDB= async()=>{

     mongoose.connection.on('connected',()=>{
          console.log("Database Connected");
     })
     await mongoose.connect(process.env.MONGOOSE_URI, { dbName: process.env.MONGO_DB_NAME || "healthcare" })
}
export default connectDB;
