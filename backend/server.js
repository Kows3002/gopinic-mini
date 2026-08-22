require('dotenv').config()
const express = require('express'), cors = require('cors'), crypto = require('crypto'), Razorpay = require('razorpay'), mongoose = require('mongoose')
const dns = require('node:dns')

// Work around Windows/Node resolvers that refuse MongoDB Atlas SRV queries.
if (process.env.MONGODB_URI?.startsWith('mongodb+srv://')) {
  dns.setServers((process.env.DNS_SERVERS || '1.1.1.1,8.8.8.8').split(',').map((server) => server.trim()))
}
const app = express(); app.use(cors()); app.use(express.json())
// Backward-compatible aliases for clients configured with only the API origin.
app.use((req,res,next)=>{if(/^\/(trips|bookings|payment)(\/|$)/.test(req.url))req.url=`/api${req.url}`;next()})
const PORT = process.env.PORT || 4000
const seedTrips = [
  { _id:'pondicherry', name:'Pondicherry', destination:'French Quarter + Promenade', date:'2026-08-24', departure:'6:00 AM', pickup:'Chennai', price:1499, capacity:20, bookedSeats:12, latitude:11.9416, longitude:79.8083 },
  { _id:'mahabalipuram', name:'Mahabalipuram', destination:'Shore Temple & sea breeze', date:'2026-08-30', departure:'5:30 AM', pickup:'Chennai', price:999, capacity:15, bookedSeats:8, latitude:12.6269, longitude:80.1927 },
  { _id:'yelagiri', name:'Yelagiri', destination:'Hills, hikes & lake picnic', date:'2026-09-06', departure:'5:00 AM', pickup:'Chennai', price:1799, capacity:20, bookedSeats:17, latitude:12.5797, longitude:78.6358 },
]
const tripSchema = new mongoose.Schema({ _id:String, name:String, destination:String, date:String, departure:String, pickup:String, price:Number, capacity:Number, bookedSeats:{type:Number,default:0}, latitude:Number, longitude:Number }, {versionKey:false})
const bookingSchema = new mongoose.Schema({ bookingId:{type:String,unique:true}, user:{name:String,email:String,mobile:String}, tripId:String, trip:Object, numberOfPassengers:Number, amount:Number, orderId:String, paymentId:String, paymentStatus:String, bookingStatus:String, createdAt:Date }, {versionKey:false})
const Trip = mongoose.model('Trip', tripSchema), Booking = mongoose.model('Booking', bookingSchema)
const memoryTrips = seedTrips.map(t=>({...t})), memoryBookings = new Map()
const isDb = () => mongoose.connection.readyState === 1
const memoryAllowed = process.env.NODE_ENV === 'test' || !process.env.MONGODB_URI
app.use((req,res,next)=>{
  const store = isDb() ? 'mongodb-atlas' : memoryAllowed ? 'memory-demo' : 'atlas-disconnected'
  res.set('X-GoPicnic-Data-Store',store)
  res.set('Access-Control-Expose-Headers','X-GoPicnic-Data-Store')
  if (!isDb() && !memoryAllowed && req.path !== '/api/health') return res.status(503).json({error:'MongoDB Atlas is disconnected. Data was not saved.'})
  next()
})
const plain = value => value?.toObject ? value.toObject() : value
const route = fn => (req,res) => Promise.resolve(fn(req,res)).catch(error => { console.error(error); if(!res.headersSent) res.status(500).json({error:'Something went wrong. Please try again.'}) })
const findTrip = id => isDb() ? Trip.findById(id).lean() : memoryTrips.find(t=>t._id===id)
const findBooking = id => isDb() ? Booking.findOne({bookingId:id}).lean() : memoryBookings.get(id)
async function saveBooking(booking){ if(isDb()) return plain(await Booking.findOneAndUpdate({bookingId:booking.bookingId},booking,{upsert:true,new:true})); memoryBookings.set(booking.bookingId,booking); return booking }

app.get('/api/health',(req,res)=>res.status(isDb()||memoryAllowed?200:503).json({ok:isDb()||memoryAllowed,database:isDb()?'mongodb-atlas':memoryAllowed?'memory-demo':'atlas-disconnected',databaseName:process.env.MONGODB_URI?'gopicnic':null}))
app.get('/api/trips',route(async(req,res)=>res.json(isDb()?await Trip.find().lean():memoryTrips)))
app.get('/api/trips/:id',route(async(req,res)=>{const trip=await findTrip(req.params.id); return trip?res.json(trip):res.status(404).json({error:'Trip does not exist'})}))
app.post('/api/trips',route(async(req,res)=>{
  const {name,destination,date,departure='6:00 AM',pickup='Chennai'}=req.body, price=Number(req.body.price), capacity=Number(req.body.capacity), latitude=Number(req.body.latitude), longitude=Number(req.body.longitude)
  if(!name||!destination||!date||price<1||capacity<1||!Number.isFinite(latitude)||!Number.isFinite(longitude)) return res.status(400).json({error:'Name, destination, date, price, capacity and valid coordinates are required'})
  const trip={_id:crypto.randomUUID(),name,destination,date,departure,pickup,price,capacity,bookedSeats:0,latitude,longitude}
  if(isDb()) await Trip.create(trip); else memoryTrips.push(trip); res.status(201).json({...trip,persistedTo:isDb()?'mongodb-atlas':'memory-demo'})
}))
app.put('/api/trips/:id',route(async(req,res)=>{
  const existing=await findTrip(req.params.id); if(!existing) return res.status(404).json({error:'Trip does not exist'})
  const update={...req.body}; ['price','capacity','latitude','longitude'].forEach(k=>{if(update[k]!==undefined)update[k]=Number(update[k])})
  if(update.capacity!==undefined&&update.capacity<existing.bookedSeats) return res.status(409).json({error:`Capacity cannot be below ${existing.bookedSeats} booked seats`})
  const trip=isDb()?plain(await Trip.findByIdAndUpdate(req.params.id,update,{new:true,runValidators:true})):Object.assign(existing,update); res.json(trip)
}))
app.post('/api/bookings',route(async(req,res)=>{
  const seats=Number(req.body.numberOfPassengers), user=req.body.user
  if(!Number.isInteger(seats)||seats<1) return res.status(400).json({error:'Choose at least one passenger'})
  if(!user?.name||!user?.email||!user?.mobile) return res.status(400).json({error:'Name, email and mobile are required'})
  let trip
  if(isDb()){
    // Atomic conditional claim: only one concurrent request can consume the final seats.
    trip=await Trip.findOneAndUpdate({_id:req.body.tripId,$expr:{$lte:[{$add:['$bookedSeats',seats]},'$capacity']}},{$inc:{bookedSeats:seats}},{new:true}).lean()
    if(!trip){const exists=await Trip.exists({_id:req.body.tripId}); return res.status(exists?409:404).json({error:exists?'Not enough seats available':'Trip does not exist'})}
  }else{
    trip=memoryTrips.find(t=>t._id===req.body.tripId); if(!trip)return res.status(404).json({error:'Trip does not exist'})
    const left=trip.capacity-trip.bookedSeats; if(left<seats)return res.status(409).json({error:left?`Only ${left} seat${left===1?'':'s'} available`:'No seats available'}); trip.bookedSeats+=seats
  }
  const booking={bookingId:`GP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,user,trip:{...trip},tripId:trip._id,numberOfPassengers:seats,amount:trip.price*seats,paymentId:null,paymentStatus:'created',bookingStatus:'pending',createdAt:new Date()}
  try{await saveBooking(booking)}catch(error){if(isDb())await Trip.updateOne({_id:trip._id},{$inc:{bookedSeats:-seats}});throw error} res.status(201).json(booking)
}))
app.get('/api/bookings/:id',route(async(req,res)=>{const booking=await findBooking(req.params.id);return booking?res.json(booking):res.status(404).json({error:'Booking does not exist'})}))
app.post('/api/payment/create',route(async(req,res)=>{
  const booking=await findBooking(req.body.bookingId); if(!booking)return res.status(404).json({error:'Booking does not exist'}); if(booking.paymentStatus==='paid'||booking.orderId)return res.status(409).json({error:'Duplicate booking/payment attempt'})
  if(process.env.RAZORPAY_KEY_ID&&process.env.RAZORPAY_KEY_SECRET){const razorpay=new Razorpay({key_id:process.env.RAZORPAY_KEY_ID,key_secret:process.env.RAZORPAY_KEY_SECRET});const order=await razorpay.orders.create({amount:booking.amount*100,currency:'INR',receipt:booking.bookingId});booking.orderId=order.id;await saveBooking(booking);return res.json({orderId:order.id,amount:order.amount,currency:order.currency,keyId:process.env.RAZORPAY_KEY_ID})}
  booking.orderId=`order_demo_${booking.bookingId}`;await saveBooking(booking);res.json({orderId:booking.orderId,amount:booking.amount*100,currency:'INR',demo:true})
}))
app.post('/api/payment/verify',route(async(req,res)=>{
  const booking=await findBooking(req.body.bookingId);if(!booking)return res.status(404).json({error:'Booking does not exist'});if(booking.paymentStatus==='paid')return res.status(409).json({error:'Duplicate payment attempt'});if(!booking.orderId||req.body.razorpay_order_id!==booking.orderId)return res.status(400).json({error:'Payment verification failed'})
  const demo=!process.env.RAZORPAY_KEY_SECRET&&req.body.razorpay_payment_id?.startsWith('demo_pay_'), expected=process.env.RAZORPAY_KEY_SECRET?crypto.createHmac('sha256',process.env.RAZORPAY_KEY_SECRET).update(`${req.body.razorpay_order_id}|${req.body.razorpay_payment_id}`).digest('hex'):''
  if(!demo&&req.body.razorpay_signature!==expected)return res.status(400).json({error:'Payment verification failed'});booking.paymentId=req.body.razorpay_payment_id;booking.paymentStatus='paid';booking.bookingStatus='confirmed';await saveBooking(booking);res.json(booking)
}))
async function start(){
  if(process.env.MONGODB_URI){
    try{
      await mongoose.connect(process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000})
      if(await Trip.countDocuments()===0) await Trip.insertMany(seedTrips)
      console.log('MongoDB Atlas connected; persistence enabled')
    }catch(error){
      console.error('MongoDB Atlas connection failed:',error.message)
      throw error
    }
  }else console.warn('MONGODB_URI is not configured; using temporary memory demo')
  return app.listen(PORT,()=>console.log(`GoPicnic API running at http://localhost:${PORT}`))
}
if(require.main===module)start()
module.exports={app,start,Trip,Booking,memoryTrips,memoryBookings}
