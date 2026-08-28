const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { db, save } = require('./db');

const SECRET = process.env.WXYZ_SECRET || 'wxyzwhosts-dev-secret-change-me';
const COOKIE = 'wxyz_token';

function publicUser(u) {
  if (!u) return null;
  const { id, username, email, displayName, avatar, createdAt, plan, coins, role } = u;
  return { id, username, email, displayName, avatar, createdAt, plan, coins, role };
}

function findUser(name) {
  const n = String(name || '').toLowerCase();
  return db().users.find(u => u.username.toLowerCase() === n || (u.email || '').toLowerCase() === n);
}

function sign(user) { return jwt.sign({ uid: user.id }, SECRET, { expiresIn: '30d' }); }

function setCookie(res, token) {
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 24 * 3600 * 1000 });
}

function currentUser(req) {
  const token = req.cookies?.[COOKIE] || (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) return null;
  try {
    const { uid } = jwt.verify(token, SECRET);
    return db().users.find(u => u.id === uid) || null;
  } catch { return null; }
}

function requireAuth(req, res, next) {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'You must be logged in' });
  req.user = u;
  next();
}

function register({ username, email, password, displayName }) {
  username = String(username || '').trim();
  email = String(email || '').trim();
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) throw new Error('Username must be 3-16 letters, numbers or underscores');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address');
  if (String(password || '').length < 6) throw new Error('Password must be at least 6 characters');
  if (findUser(username)) throw new Error('That username is already taken');
  if (findUser(email)) throw new Error('That email already has an account');
  const user = {
    id: crypto.randomUUID(),
    username, email,
    displayName: displayName?.trim() || username,
    hash: bcrypt.hashSync(password, 10),
    avatar: `https://api.dicebear.com/7.x/pixel-art/svg?seed=${encodeURIComponent(username)}`,
    createdAt: Date.now(),
    plan: 'Free 24/7',
    coins: 500,
    role: 'owner'
  };
  db().users.push(user);
  save();
  return user;
}

function login({ username, password }) {
  const user = findUser(username);
  if (!user || !bcrypt.compareSync(String(password || ''), user.hash)) throw new Error('Wrong username or password');
  return user;
}

module.exports = { SECRET, COOKIE, publicUser, findUser, sign, setCookie, currentUser, requireAuth, register, login };
