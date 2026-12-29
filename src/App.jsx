
function formatTokenAmount(amount) {
  if (!Number.isFinite(amount)) return "Checking...";
  if (amount >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toFixed(3)}B`;
  }
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(3)}M`;
  }
  return amount.toLocaleString("en-US", {
    maximumFractionDigits: 4,
  });
}

function CreateToken() {
  const { publicKey, connected, sendTransaction } = useWallet();
  const { connection } = useConnection();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [website, setWebsite] = useState("");
  const [twitter, setTwitter] = useState("");
  const [telegram, setTelegram] = useState("");
  const [image, setImage] = useState(null);
  const [message, setMessage] = useState("");
  const [launching, setLaunching] = useState(false);
  const [uploadedData, setUploadedData] = useState(null);
  const [launchResult, setLaunchResult] = useState(null);

  function resetResult() {
    setUploadedData(null);
    setLaunchResult(null);
    setMessage("");
  }

  function handleImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const allowedTypes = ["image/png", "image/jpeg", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      setMessage("Only PNG, JPG and WEBP images are supported.");
      setImage(null);
      resetResult();
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setMessage("The image must be smaller than 5 MB.");
      setImage(null);
      resetResult();
      event.target.value = "";
      return;
    }

    setImage(file);
    resetResult();
  }

  async function readCreatorAllocation(mintAddress) {
    const supplyResponse = await connection.getTokenSupply(
      mintAddress,
      "confirmed"
    );

    const supplyAmount = Number(supplyResponse.value.amount);
    const decimals = supplyResponse.value.decimals;

    if (!Number.isFinite(supplyAmount) || supplyAmount <= 0) {
      throw new Error("Token supply is not available yet.");
    }

    let creatorAmount = 0n;
    let balanceFound = false;

    // Allow the new token account a little time to appear in RPC.
    for (let attempt = 0; attempt < 4; attempt++) {
      const accounts = await connection.getParsedTokenAccountsByOwner(
        publicKey,
        { mint: mintAddress },
        "confirmed"
      );

      creatorAmount = accounts.value.reduce((total, account) => {
        const amount =
          account.account.data.parsed.info.tokenAmount.amount;
        return total + BigInt(amount);
      }, 0n);

      if (creatorAmount > 0n) {
        balanceFound = true;
        break;
      }

      await new Promise(resolve => setTimeout(resolve, 1500));
    }

    if (!balanceFound) {
      throw new Error(
        "Your token balance is not visible in the RPC response yet."
      );
    }

    const rawCreatorAmount = Number(creatorAmount);
    const creatorTokens = rawCreatorAmount / Math.pow(10, decimals);
    const totalSupply = supplyAmount / Math.pow(10, decimals);

    return {
      creatorTokens,
      totalSupply,
      ownershipPercent: (creatorTokens / totalSupply) * 100,
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (launching) return;

    if (!connected || !publicKey) {
      setMessage("Connect your Phantom wallet first.");
      return;
    }

    if (!name.trim() || !symbol.trim()) {
      setMessage("Enter a token name and symbol.");
      return;
    }

    const cleanSymbol = symbol.trim().toUpperCase();

    if (!/^[A-Z0-9]{1,10}$/.test(cleanSymbol)) {
      setMessage("Symbol must contain 1–10 letters or numbers.");
      return;
    }

    if (!image) {
      setMessage("Choose a token image.");
      return;
    }

    if (description.trim().length > 500) {
      setMessage("Description cannot exceed 500 characters.");
      return;
    }

    setLaunching(true);
    setMessage("Uploading token image and metadata...");
    setUploadedData(null);
    setLaunchResult(null);

    let mintKeypair = null;

    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      formData.append("symbol", cleanSymbol);
      formData.append("description", description.trim());
      formData.append("website", website.trim());
      formData.append("twitter", twitter.trim());
      formData.append("telegram", telegram.trim());
      formData.append("image", image);

      const uploadResponse = await fetch(
        `${API_BASE_URL}/api/token/metadata`,
        {
          method: "POST",
          body: formData,
        }
      );

      const uploadResult = await readApiResponse(
        uploadResponse,
        "Token metadata upload failed."
      );

      if (!uploadResult.uri || !uploadResult.imageUrl) {
        throw new Error("R2 did not return the image and metadata URLs.");
      }

      setUploadedData(uploadResult);
      setMessage("Preparing Solana token creation transaction...");

      mintKeypair = Keypair.generate();

      const buildResponse = await fetch(
        `${API_BASE_URL}/api/token/build`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            publicKey: publicKey.toBase58(),
            mint: mintKeypair.publicKey.toBase58(),
            name: name.trim(),
            symbol: cleanSymbol,
            uri: uploadResult.uri,
            amount: INITIAL_BUY_SOL,
            denominatedInSol: "true",
            slippage: 10,
            priorityFee: PRIORITY_FEE_SOL,
            pool: "pump",
          }),
        }
      );

      const buildResult = await readApiResponse(
        buildResponse,
        "Could not build the token launch transaction."
      );

      if (!buildResult.transaction) {
        throw new Error("The Worker did not return a launch transaction.");
      }

      const binary = atob(buildResult.transaction);
      const binaryTransaction = Uint8Array.from(
        binary,
        character => character.charCodeAt(0)
      );

      const transaction = VersionedTransaction.deserialize(
        binaryTransaction
      );

      const requiredSignerCount =
        transaction.message.header.numRequiredSignatures;

      const requiredSigners =
        transaction.message.staticAccountKeys.slice(
          0,
          requiredSignerCount
        );

      const mintIsRequired = requiredSigners.some(
        key => key.equals(mintKeypair.publicKey)
      );

      const walletIsRequired = requiredSigners.some(
        key => key.equals(publicKey)
      );

      if (!mintIsRequired || !walletIsRequired) {
        throw new Error(
          "Launch transaction signer verification failed. Nothing was submitted."
        );
      }

      transaction.sign([mintKeypair]);

      setMessage("Review and approve the launch transaction in Phantom.");

      const signature = await sendTransaction(
        transaction,
        connection,
        {
          preflightCommitment: "confirmed",
          skipPreflight: false,
          maxRetries: 3,
        }
      );

      setMessage("Transaction submitted. Waiting for confirmation...");

      const confirmation = await connection.confirmTransaction(
        signature,
        "confirmed"
      );

      if (confirmation.value?.err) {
        throw new Error(
          `Solana reported a transaction failure: ${JSON.stringify(
            confirmation.value.err
          )}. Check the transaction on Solscan.`
        );
      }

      const mintAddress = mintKeypair.publicKey.toBase58();

      // Record successful creation before attempting the balance lookup.
      setLaunchResult({
        mint: mintAddress,
        signature,
        solscan: `https://solscan.io/token/${mintAddress}`,
        transactionUrl: `https://solscan.io/tx/${signature}`,
        allocation: null,
        allocationError: null,
      });

      setMessage("Token created! Reading your actual token allocation...");

      try {
        const allocation = await readCreatorAllocation(
          mintKeypair.publicKey
        );

        setLaunchResult(previous => ({
          ...previous,
          allocation,
        }));

        setMessage("Token successfully created. Your allocation is confirmed.");
      } catch (allocationError) {
        setLaunchResult(previous => ({
          ...previous,
          allocationError: allocationError.message,
        }));

        setMessage(
          "Token created successfully. Your allocation could not be read yet; check Solscan."
        );
      }
    } catch (error) {
      const errorMessage = error?.message || "Token launch failed.";

      if (
        errorMessage.toLowerCase().includes("user rejected") ||
        errorMessage.toLowerCase().includes("rejected the request")
      ) {
        setMessage(
          "Transaction approval was cancelled in Phantom. No launch was submitted."
        );
      } else {
        setMessage(errorMessage);
      }
    } finally {
      if (mintKeypair) {
        mintKeypair.secretKey.fill(0);
        mintKeypair = null;
      }

      setLaunching(false);
    }
  }

  return (
    <div className="create-layout">
      <div className="create-form-panel">
        <SectionTitle
          eyebrow="Launch a project"
          title="Create a token"
          description="Create your token and see your actual creator allocation."
        />

        <div className="storage-warning">
          <ShieldCheck size={19} />
          <div>
            <strong>Token hosting configured</strong>
            <p>
              Token images and metadata are stored in Cloudflare R2 and
              served through HTTPS.
            </p>
          </div>
        </div>

        <div className="launch-info-panel">
          <h2>Token economics</h2>
          <div className="launch-step">
            <span>01</span>
            <div>
              <strong>Total token supply</strong>
              <p>Read from the created token on Solana.</p>
            </div>
          </div>
          <div className="launch-step">
            <span>02</span>
            <div>
              <strong>Initial buy: {INITIAL_BUY_SOL} SOL</strong>
              <p>Your initial purchase is included in the launch transaction.</p>
            </div>
          </div>
          <div className="launch-step">
            <span>03</span>
            <div>
              <strong>Your creator allocation</strong>
              <p>
                Your actual token balance and percentage will be displayed
                after launch confirmation.
              </p>
            </div>
          </div>
        </div>

        <form className="create-form" onSubmit={handleSubmit}>
          <label>
            Token name
            <input
              value={name}
              onChange={event => {
                setName(event.target.value);
                resetResult();
              }}
              placeholder="Example: Moon Mission"
              maxLength={32}
              required
            />
          </label>

          <label>
            Token symbol
            <input
              value={symbol}
              onChange={event => {
                setSymbol(
                  event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")
                );
                resetResult();
              }}
              placeholder="MOON"
              maxLength={10}
              required
            />
          </label>

          <label>
            Description
            <textarea
              value={description}
              onChange={event => {
                setDescription(event.target.value);
                resetResult();
              }}
              placeholder="Describe your project..."
              rows={4}
              maxLength={500}
            />
          </label>

          <label>
            Token image
            <div className="upload-box">
              <ImagePlus size={24} />
              <span>{image ? image.name : "Choose an image"}</span>
              <small>PNG, JPG or WEBP — maximum 5 MB</small>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImage}
              />
            </div>
          </label>

          <div className="form-divider" />
          <div className="form-subheading">Social links</div>

          <label>
            Website
            <input
              value={website}
              onChange={event => {
                setWebsite(event.target.value);
                resetResult();
              }}
              placeholder="https://yourwebsite.com"
            />
          </label>

          <label>
            X / Twitter
            <input
              value={twitter}
              onChange={event => {
                setTwitter(event.target.value);
                resetResult();
              }}
              placeholder="https://x.com/yourproject"
            />
          </label>

          <label>
            Telegram
            <input
              value={telegram}
              onChange={event => {
                setTelegram(event.target.value);
                resetResult();
              }}
              placeholder="https://t.me/yourproject"
            />
          </label>

          {message && (
            <div className="create-message" role="status">
              {launchResult ? (
                <ShieldCheck size={17} />
              ) : (
                <AlertCircle size={17} />
              )}
              <span>{message}</span>
            </div>
          )}

          <button
            className="primary-button full-button"
            type="submit"
            disabled={launching || !connected}
          >
            {launching ? (
              <>
                <LoaderCircle size={17} className="loading-icon" />
                Launching token...
              </>
            ) : (
              <>
                <Rocket size={17} />
                Create token on Solana
              </>
            )}
          </button>

          {!connected && (
            <p className="form-note">
              Connect your Phantom wallet before launching.
            </p>
          )}

          <p className="form-note">
            Initial buy: {INITIAL_BUY_SOL} SOL. Priority fee:{" "}
            {PRIORITY_FEE_SOL} SOL. Network fees and additional on-chain
            costs are extra. Review the total in Phantom before approving.
          </p>

          {uploadedData && (
            <div className="storage-warning">
              <ShieldCheck size={19} />
              <div>
                <strong>Metadata uploaded to R2</strong>
                <p>
                  <a href={uploadedData.imageUrl} target="_blank" rel="noopener noreferrer">
                    Open token image
                  </a>
                </p>
                <p>
                  <a href={uploadedData.uri} target="_blank" rel="noopener noreferrer">
                    Open token metadata
                  </a>
                </p>
              </div>
            </div>
          )}

          {launchResult && (
            <>
              <div className="storage-warning">
                <ShieldCheck size={19} />
                <div>
                  <strong>Token created successfully</strong>
                  <p>Token address:</p>
                  <code>{launchResult.mint}</code>
                  <p>
                    <a href={launchResult.solscan} target="_blank" rel="noopener noreferrer">
                      View token on Solscan
                    </a>
                  </p>
                  <p>
                    <a href={launchResult.transactionUrl} target="_blank" rel="noopener noreferrer">
                      View launch transaction
                    </a>
                  </p>
                </div>
              </div>

              <div className="launch-info-panel">
                <div className="launch-info-icon">
                  <BarChart3 size={28} />
                </div>
                <h2>Your token allocation</h2>

                {launchResult.allocation ? (
                  <>
                    <div className="launch-step">
                      <span>01</span>
                      <div>
                        <strong>Total supply</strong>
                        <p>
                          {formatTokenAmount(
                            launchResult.allocation.totalSupply
                          )}{" "}
                          tokens
                        </p>
                      </div>
                    </div>

                    <div className="launch-step">
                      <span>02</span>
                      <div>
                        <strong>Your tokens</strong>
                        <p>
                          {formatTokenAmount(
                            launchResult.allocation.creatorTokens
                          )}{" "}
                          tokens
                        </p>
                      </div>
                    </div>

                    <div className="launch-step">
                      <span>03</span>
                      <div>
                        <strong>Your ownership</strong>
                        <p>
                          {launchResult.allocation.ownershipPercent.toFixed(4)}%
                          of total supply
                        </p>
                      </div>
                    </div>
                  </>
                ) : (
                  <p>
                    {launchResult.allocationError ||
                      "Reading your token allocation..."}
                  </p>
                )}
              </div>
            </>
          )}
        </form>
      </div>

      <div className="launch-info-panel">
        <div className="launch-info-icon">
          <Rocket size={28} />
        </div>
        <h2>Your project starts here.</h2>
        <p>
          Prepare your token identity, upload its metadata and approve
          the launch transaction through Phantom.
        </p>
        <div className="launch-step">
          <span>01</span>
          <div>
            <strong>Token details</strong>
            <p>Name, symbol and description.</p>
          </div>
        </div>
        <div className="launch-step">
          <span>02</span>
          <div>
            <strong>Project identity</strong>
            <p>Image and social links stored in R2.</p>
          </div>
        </div>
        <div className="launch-step">
          <span>03</span>
          <div>
            <strong>Launch on Solana</strong>
            <p>Mint keypair and Phantom transaction approval.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
