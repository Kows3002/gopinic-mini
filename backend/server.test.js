process.env.NODE_ENV = 'test'
const test = require('node:test')
const assert = require('node:assert/strict')
const { app, memoryTrips } = require('./server')

test('trip, booking and verified demo payment flow', async (t) => {
  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api`
  const aliasResponse = await fetch(`http://127.0.0.1:${server.address().port}/trips`)
  assert.equal(aliasResponse.status, 200)
  const tripsResponse = await fetch(`${base}/trips`)
  assert.equal(tripsResponse.status, 200)
  assert.ok((await tripsResponse.json()).length >= 3)

  const bookingResponse = await fetch(`${base}/bookings`, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({ tripId:'pondicherry', numberOfPassengers:2, user:{name:'Test Guest',email:'test@example.com',mobile:'9999999999'} }) })
  assert.equal(bookingResponse.status, 201)
  const booking = await bookingResponse.json()
  assert.equal(booking.amount, 2998)

  const orderResponse = await fetch(`${base}/payment/create`, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({bookingId:booking.bookingId}) })
  assert.equal(orderResponse.status, 200)
  const order = await orderResponse.json()
  const verifyResponse = await fetch(`${base}/payment/verify`, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({bookingId:booking.bookingId,razorpay_order_id:order.orderId,razorpay_payment_id:'demo_pay_test'}) })
  assert.equal(verifyResponse.status, 200)
  assert.equal((await verifyResponse.json()).bookingStatus, 'confirmed')
})

test('never accepts more passengers than remaining seats', async (t) => {
  const server = app.listen(0)
  t.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api`
  const trip = memoryTrips.find((item) => item._id === 'yelagiri')
  trip.bookedSeats = trip.capacity - 2
  const request = () => fetch(`${base}/bookings`, { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({tripId:trip._id,numberOfPassengers:2,user:{name:'Guest',email:`${Math.random()}@example.com`,mobile:'9999999999'}}) })
  const responses = await Promise.all([request(), request()])
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409])
  assert.equal(trip.bookedSeats, trip.capacity)
})
