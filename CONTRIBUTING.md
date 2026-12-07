# Contributing

Thanks for looking. This kit is small on purpose: one Worker, no dependencies, a test file you can read in one sitting.

- **Run the tests before you send anything:** `npm test`. They run offline with no secrets.
- **Keep the line honest.** Changes must not let the model state anything that isn't an editor-entered, in-force fact, and must never store a phone number. A pull request that weakens either will not be merged.
- **Place-specific things belong in `readers-rep.config.js`**, not in the code. If you find "Minnesota" or a city name in `src/`, that is a bug; please report it.
- **Welcome:** a model-agnostic layer (so an open model can answer), more feed readers for other agencies and councils, native-reviewed fixed messages in more languages, accessibility fixes on the public and desk pages.
- **Small pull requests** with a test, and a sentence on why. Open an issue first for anything large.
- **Security issues:** don't file them in public. Email the contact address on the repository profile.
- Contributions are licensed under Apache-2.0, the same as the project.
