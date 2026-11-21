const express = require("express");
const {
  tempScope,
  uploadForEncrypt,
  uploadForDecrypt,
} = require("../middleware/upload");
const {
  handleEncrypt,
  handleDecrypt,
} = require("../controllers/crypto.controller");

const router = express.Router();

router.post("/encrypt", tempScope, uploadForEncrypt, handleEncrypt);
router.post("/decrypt", tempScope, uploadForDecrypt, handleDecrypt);

module.exports = router;
