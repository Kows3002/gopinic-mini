import { createContext, useContext, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './App.css'
import './ui-overrides.css'

const configuredApiUrl = import.meta.env.VITE_API_URL?.replace(/\/+$/, '')
const API = configuredApiUrl ? (configuredApiUrl.endsWith('/api') ? configuredApiUrl : `${configuredApiUrl}/api`) : 'http://localhost:4000/api'
const fallbackTrips = [
  { _id: 'pondicherry', name: 'Pondicherry', destination: 'French Quarter + Promenade', date: '2026-08-24', departure: '6:00 AM', pickup: 'Chennai', price: 1499, capacity: 20, bookedSeats: 12, latitude: 11.9416, longitude: 79.8083 },
  { _id: 'mahabalipuram', name: 'Mahabalipuram', destination: 'Shore Temple & sea breeze', date: '2026-08-30', departure: '5:30 AM', pickup: 'Chennai', price: 999, capacity: 15, bookedSeats: 8, latitude: 12.6269, longitude: 80.1927 },
  { _id: 'yelagiri', name: 'Yelagiri', destination: 'Hills, hikes & lake picnic', date: '2026-09-06', departure: '5:00 AM', pickup: 'Chennai', price: 1799, capacity: 20, bookedSeats: 17, latitude: 12.5797, longitude: 78.6358 },
]
const tripImages = {
  pondicherry: 'https://thegypsychiring.com/wp-content/uploads/2021/03/Puducherry.jpg',
  mahabalipuram: 'https://images.squarespace-cdn.com/content/v1/6298cb774cf3830bc9b342bf/43520f15-6264-4e2c-919d-e3b7056b54ff/shore-temple-mahabalipuram.jpg?format=1200w',
  yelagiri: 'https://upload.wikimedia.org/wikipedia/commons/5/52/Yelagiri_Lake.jpg',
}
const tripImage = (trip) => tripImages[trip._id] || '/hero.png'
const money = (value) => `\u20B9${Number(value).toLocaleString('en-IN')}`
const dateLabel = (date) => new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[character]))
const markerIcon = L.divIcon({ className: 'pin', html: '<span></span>', iconSize: [28, 28], iconAnchor: [14, 28] })
const routeFromPath = (pathname) => pathname === '/admin' ? 'admin' : pathname.startsWith('/trips/') ? 'trip' : pathname.startsWith('/bookings/') ? 'confirmed' : 'explore'

const MapContext = createContext(null)

function MapContainer({ center, zoom, children }) {
  const elementRef = useRef(null)
  const mapRef = useRef(null)
  const initialCenter = useRef(center)
  const initialZoom = useRef(zoom)
  const [map, setMap] = useState(null)
  useEffect(() => {
    if (!elementRef.current || mapRef.current) return undefined
    const instance = L.map(elementRef.current, { zoomControl: true, scrollWheelZoom: false, minZoom: 7, maxZoom: 12, maxBounds: [[8.0, 76.0], [14.0, 81.5]], maxBoundsViscosity: 1 }).setView(initialCenter.current, initialZoom.current)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap' }).addTo(instance)
    mapRef.current = instance; setMap(instance)
    return () => { instance.remove(); mapRef.current = null }
  }, [])
  return <div ref={elementRef} className="leaflet-container"><MapContext.Provider value={map}>{map && children}</MapContext.Provider></div>
}

function Marker({ position, icon, eventHandlers, popup }) {
  const map = useContext(MapContext)
  useEffect(() => {
    if (!map) return undefined
    const marker = L.marker(position, { icon }).addTo(map)
    if (eventHandlers?.click) marker.on('click', eventHandlers.click)
    if (popup) marker.bindPopup(popup, { className: 'trip-popup', offset: [0, -22] })
    return () => marker.remove()
  }, [map, position, icon, eventHandlers, popup])
  return null
}

function Recenter({ trip }) {
  const map = useContext(MapContext)
  useEffect(() => { map.setView([trip.latitude, trip.longitude], 8) }, [map, trip])
  return null
}

function App() {
  const [trips, setTrips] = useState(fallbackTrips)
  const [view, setViewState] = useState(() => routeFromPath(window.location.pathname))
  const setView = (nextView) => { const path = nextView === 'admin' ? '/admin' : '/explore'; window.history.pushState({}, '', path); setViewState(nextView) }
  const [selected, setSelected] = useState(fallbackTrips[0])
  const [passengers, setPassengers] = useState(1)
  const [booking, setBooking] = useState(null)
  const [user, setUser] = useState({ name: '', email: '', mobile: '' })
  const [message, setMessage] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [adminForm, setAdminForm] = useState({ name: '', destination: '', date: '2026-09-12', departure: '6:00 AM', pickup: 'Chennai', price: 999, capacity: 20, latitude: 13.08, longitude: 80.27 })
  useEffect(() => {
    fetch(`${API}/trips`).then((response) => response.ok ? response.json() : Promise.reject()).then((items) => {
      setTrips(items)
      const directTripId = decodeURIComponent(window.location.pathname.split('/')[2] || '')
      const directTrip = items.find((trip) => trip._id === directTripId)
      if (directTrip) setSelected(directTrip)
      else if (window.location.pathname.startsWith('/trips/')) { setMessage('Trip does not exist'); window.history.replaceState({}, '', '/explore'); setViewState('explore') }
    }).catch(() => {})
    const bookingIdFromPath = window.location.pathname.match(/^\/bookings\/([^/]+)\/confirmed$/)?.[1]
    if (bookingIdFromPath) fetch(`${API}/bookings/${bookingIdFromPath}`).then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error); setBooking(data); setSelected(data.trip) }).catch((error) => { setMessage(error.message); window.history.replaceState({}, '', '/explore'); setViewState('explore') })
    const onPopState = () => setViewState(routeFromPath(window.location.pathname))
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
  const navigate = (nextView, path) => { window.history.pushState({}, '', path); setViewState(nextView); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const openTrip = (trip) => { setSelected(trip); setPassengers(1); setMessage(''); navigate('trip', `/trips/${encodeURIComponent(trip._id)}`) }
  const available = selected.capacity - selected.bookedSeats
  const createBooking = async () => {
    setMessage('')
    if (!user.name || !user.email || !user.mobile) { setMessage('Add your name, email and mobile to continue.'); return }
    try {
      const response = await fetch(`${API}/bookings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tripId: selected._id, numberOfPassengers: passengers, user }) })
      const data = await response.json(); if (!response.ok) throw new Error(data.error)
      const paymentResponse = await fetch(`${API}/payment/create`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: data.bookingId }) })
      const payment = await paymentResponse.json(); if (!paymentResponse.ok) throw new Error(payment.error)
      if (payment.keyId) {
        await new Promise((resolve, reject) => { const script = document.createElement('script'); script.src = 'https://checkout.razorpay.com/v1/checkout.js'; script.onload = resolve; script.onerror = reject; document.body.appendChild(script) })
        const checkout = new window.Razorpay({ key: payment.keyId, amount: payment.amount, currency: payment.currency, name: 'GoPicnic', description: selected.name, order_id: payment.orderId, handler: async (result) => { const verify = await fetch(`${API}/payment/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: data.bookingId, ...result }) }); const confirmation = await verify.json(); if (!verify.ok) { setMessage(confirmation.error); return }; setBooking(confirmation); navigate('confirmed', `/bookings/${confirmation.bookingId}/confirmed`) }, modal: { ondismiss: () => setMessage('Payment was cancelled. Your booking remains pending.') } }); checkout.open()
      } else {
        const verify = await fetch(`${API}/payment/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: data.bookingId, razorpay_order_id: payment.orderId, razorpay_payment_id: `demo_pay_${Date.now()}`, razorpay_signature: payment.demoSignature || '' }) })
        const confirmation = await verify.json(); if (!verify.ok) throw new Error(confirmation.error); setBooking(confirmation); navigate('confirmed', `/bookings/${confirmation.bookingId}/confirmed`)
      }
    } catch (error) { setMessage(error.message || 'Something went wrong. Please try again.') }
  }
  const saveTrip = async (event) => {
    event.preventDefault()
    const response = await fetch(`${API}/trips${editingId ? `/${editingId}` : ''}`, { method: editingId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(adminForm) })
    if (!response.ok) { const data = await response.json().catch(() => ({})); setMessage(data.error || 'Could not save trip. Check the server.'); return }
    const savedTrip = await response.json()
    const refreshResponse = await fetch(`${API}/trips`)
    const persistedTrips = await refreshResponse.json()
    if (!refreshResponse.ok || !persistedTrips.some((trip) => trip._id === savedTrip._id)) { setMessage('Trip was not found after saving. Please retry.'); return }
    setTrips(persistedTrips)
    const dataStore = response.headers.get('X-GoPicnic-Data-Store')
    setMessage(dataStore === 'mongodb-atlas' ? editingId ? 'Changes saved to MongoDB Atlas.' : 'Trip saved to MongoDB Atlas and published.' : 'Saved to temporary memory only. MongoDB Atlas is not connected.')
    setEditingId(null); setAdminForm({ ...adminForm, name: '', destination: '' })
  }
  const editTrip = (trip) => { setEditingId(trip._id); setAdminForm({ name: trip.name, destination: trip.destination, date: trip.date, departure: trip.departure || '6:00 AM', pickup: trip.pickup || 'Chennai', price: trip.price, capacity: trip.capacity, latitude: trip.latitude, longitude: trip.longitude }); setMessage('') }
  return <div className="app-shell">
    <header className="topbar"><button className="brand" onClick={() => navigate('explore', '/explore')}><img src="/gopicnic-logo.png" alt="GoPicnic" /><span className="company-name">GoPicnic Technology<br />Solutions Pvt Ltd</span></button><nav><button className={view === 'explore' ? 'active' : ''} onClick={() => navigate('explore', '/explore')}>Trips</button></nav><span className="status"><i /> Departing Chennai</span></header>
    {view === 'explore' && <main><section className="intro"><div><p className="kicker">Trips leaving Chennai</p><h1>Pick a route.<br /><em>Pack light.</em></h1><p className="lede">One-day trips with the bus, plan and people sorted. You only need to show up on time.</p></div><div className="route-note"><span>ROUTE BOARD</span><strong>{trips.length} trips open</strong><small>Seats updated live</small></div></section><section className="explorer"><div className="trip-list"><div className="section-heading"><div><span className="eyebrow">DEPARTURES</span><h2>Choose your trip</h2></div><span className="seat-legend"><i /> booking open</span></div>{trips.map((trip, index) => <article className={`trip-row ${selected._id === trip._id ? 'selected' : ''}`} key={trip._id} onClick={() => setSelected(trip)}><div className="trip-photo" style={{backgroundImage:`url("${tripImage(trip)}"), url("/hero.png")`}}><span>{String(index + 1).padStart(2, '0')}</span></div><div className="trip-copy"><h3>{trip.name}</h3><p>{trip.destination}</p><span className="trip-date">{dateLabel(trip.date)} · {trip.departure || '6:00 AM'}</span></div><div className="trip-stat"><strong>{money(trip.price)}</strong><span>per person</span></div><div className="trip-stat"><strong>{trip.capacity - trip.bookedSeats}</strong><span>seats left</span></div><button className="arrow-button" onClick={(event) => { event.stopPropagation(); openTrip(trip) }}>Trip details</button></article>)}</div><div className="map-panel"><div className="map-label"><span className="eyebrow">ROUTE MAP</span><strong>Trips from Chennai</strong></div><MapContainer center={[12.3, 79.5]} zoom={8}>{trips.map((trip) => <Marker key={trip._id} position={[trip.latitude, trip.longitude]} icon={markerIcon} eventHandlers={{ click: () => setSelected(trip) }} popup={`<strong>${escapeHtml(trip.name)} trip</strong><br>${trip.bookedSeats} people joined<br>${money(trip.price)}/person<br>${dateLabel(trip.date)} · ${escapeHtml(trip.departure || '6:00 AM')}<br><a class="popup-link" href="/trips/${encodeURIComponent(trip._id)}">View trip</a>`} />)}</MapContainer><div className="map-card"><span>{selected.bookedSeats} people booked</span><strong>{selected.name}</strong><small>{money(selected.price)}/person · {dateLabel(selected.date)}</small><button onClick={() => openTrip(selected)}>Open route</button></div><div className="map-footer">Approximate trip locations <span>No live tracking</span></div></div></section></main>}
    {view === 'trip' && <main className="detail-layout"><button className="back-link" onClick={() => setView('explore')}>All trips</button><div className="detail-hero"><div><p className="kicker">ROUTE DETAILS</p><h1>{selected.name}<br /><em>one day trip.</em></h1><p className="lede">{selected.destination}. Pickup, travel and the day’s plan are included.</p></div><div className="detail-map"><MapContainer center={[selected.latitude, selected.longitude]} zoom={9}><Marker position={[selected.latitude, selected.longitude]} icon={markerIcon} /><Recenter trip={selected} /></MapContainer></div></div><section className="detail-content"><div className="facts"><div><span>DATE</span><strong>{dateLabel(selected.date)}</strong></div><div><span>BUS LEAVES</span><strong>{selected.departure || '6:00 AM'}</strong></div><div><span>PICKUP</span><strong>{selected.pickup || 'Chennai'}</strong></div><div><span>SEATS</span><strong>{selected.bookedSeats} booked · {available} left</strong></div></div><div className="booking-box"><span className="eyebrow">BOOK TICKETS</span><h2>Passenger details</h2><div className="guest-fields"><input aria-label="Name" placeholder="Your name" value={user.name} onChange={(e) => setUser({...user, name:e.target.value})} /><input aria-label="Email" type="email" placeholder="Email address" value={user.email} onChange={(e) => setUser({...user, email:e.target.value})} /><input aria-label="Mobile" type="tel" placeholder="Mobile number" value={user.mobile} onChange={(e) => setUser({...user, mobile:e.target.value})} /></div><div className="price-line"><span>One ticket</span><strong>{money(selected.price)}</strong></div><div className="passenger-control"><span>Tickets</span><div><button aria-label="Remove passenger" onClick={() => setPassengers(Math.max(1, passengers - 1))}>−</button><strong>{passengers}</strong><button aria-label="Add passenger" onClick={() => setPassengers(Math.min(available, passengers + 1))}>+</button></div></div><div className="total-line"><span>To pay</span><strong>{money(selected.price * passengers)}</strong></div>{message && <p className="error">{message}</p>}<button className="primary-button" disabled={!available || passengers > available} onClick={createBooking}>{available ? 'Continue to payment' : 'Trip sold out'}</button><small>Razorpay secure checkout · Test mode</small></div></section></main>}
    {view === 'confirmed' && <main className="confirmation"><span className="success-mark">✓</span><p className="kicker">YOUR NEXT GOOD DAY</p><h1>Booking<br /><em>confirmed.</em></h1><p className="lede">Your spot is saved. We’ll see you at the pickup point.</p><div className="receipt"><div><span>BOOKING ID</span><strong>{booking?.bookingId}</strong></div><div><span>TRIP</span><strong>{booking?.trip?.name || selected.name}</strong></div><div><span>PASSENGERS</span><strong>{booking?.numberOfPassengers || passengers}</strong></div><div><span>AMOUNT</span><strong>{money(booking?.amount || selected.price * passengers)}</strong></div><div><span>PAYMENT</span><strong className="paid">● Successful</strong></div></div><button className="primary-button narrow" onClick={() => setView('explore')}>Explore more trips</button></main>}
    {view === 'admin' && <main className="admin-page"><p className="kicker">HOST CONSOLE</p><h1>Put a good day<br /><em>on the board.</em></h1><p className="lede">Publish a new escape or select an existing trip below to update its schedule, price, capacity and map location.</p><form className="admin-form" onSubmit={saveTrip}><label>Trip name<input required value={adminForm.name} onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })} placeholder="e.g. Pulicat Lake" /></label><label>Destination<input required value={adminForm.destination} onChange={(e) => setAdminForm({ ...adminForm, destination: e.target.value })} placeholder="What will guests see?" /></label><label>Date<input type="date" required value={adminForm.date} onChange={(e) => setAdminForm({ ...adminForm, date: e.target.value })} /></label><label>Departure<input required value={adminForm.departure} onChange={(e) => setAdminForm({ ...adminForm, departure: e.target.value })} /></label><label>Pickup<input required value={adminForm.pickup} onChange={(e) => setAdminForm({ ...adminForm, pickup: e.target.value })} /></label><label>Price / person<input type="number" min="1" required value={adminForm.price} onChange={(e) => setAdminForm({ ...adminForm, price: e.target.value })} /></label><label>Capacity<input type="number" min="1" required value={adminForm.capacity} onChange={(e) => setAdminForm({ ...adminForm, capacity: e.target.value })} /></label><label>Latitude<input type="number" step="any" required value={adminForm.latitude} onChange={(e) => setAdminForm({ ...adminForm, latitude: e.target.value })} /></label><label>Longitude<input type="number" step="any" required value={adminForm.longitude} onChange={(e) => setAdminForm({ ...adminForm, longitude: e.target.value })} /></label><button className="primary-button" type="submit">{editingId ? 'Save changes' : 'Publish trip'}</button>{editingId && <button className="cancel-button" type="button" onClick={() => setEditingId(null)}>Cancel edit</button>}</form>{message && <p className="success-text">{message}</p>}<section className="admin-trips"><span className="eyebrow">LIVE TRIPS</span>{trips.map((trip) => <button key={trip._id} onClick={() => editTrip(trip)}><span><strong>{trip.name}</strong><small>{dateLabel(trip.date)} · {trip.bookedSeats}/{trip.capacity} booked</small></span><b>Edit</b></button>)}</section></main>}
    <footer><span>© 2026 GoPicnic Technology Solutions Pvt Ltd</span><span>Weekend routes from Chennai</span><span>Test build · Razorpay sandbox</span></footer>
  </div>
}

export default App
