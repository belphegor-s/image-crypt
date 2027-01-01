# image-crypt

lock a picture with a password, in your browser.

the picture becomes a `.crypt` file that only the password opens. nothing is uploaded, and there is no server.

live at [image-crypt-app.netlify.app](https://image-crypt-app.netlify.app)

## run

```bash
npm i
npm run dev
```

`npm test` checks the encryption.

## how it works

- aes-256-gcm through web crypto, with a key from 600,000 rounds of pbkdf2-sha-256
- a fresh salt and iv for every file, and any change to the file is noticed
- the name and type of the picture are encrypted too
- the content security policy blocks the page from sending data anywhere

the file format is at the top of [src/vault.js](src/vault.js).
