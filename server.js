const express = require("express");
const cors = require("cors");
const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

function normalizeInput(text) {
  if (!text) return "";
  return String(text).trim();
}

function extractNumbers(text) {
  const matches = text.match(/[\d.,]+/g);
  if (!matches || matches.length < 2) return null;
  return [matches[0], matches[1]];
}

function cleanNumber(value) {
  if (value === undefined || value === null) return NaN;

  let str = String(value).trim();
  str = str.replace(/[^\d.,]/g, "");

  if (str.includes(".") && str.includes(",")) {
    str = str.replace(/\./g, "");
    str = str.replace(",", ".");
  } else if (str.includes(".")) {
    if (/^\d{1,3}(\.\d{3})+$/.test(str)) {
      str = str.replace(/\./g, "");
    }
  } else if (str.includes(",")) {
    if (/^\d{1,3}(,\d{3})+$/.test(str)) {
      str = str.replace(/,/g, "");
    } else {
      str = str.replace(",", ".");
    }
  }

  return parseFloat(str);
}

function calculateOffer(amount, desiredMonthly) {
  if (isNaN(amount) || isNaN(desiredMonthly)) {
    return {
      success: false,
      message: `Teşekkür ederiz.

Bilgilerinizi net olarak işleyemedik.

Lütfen kredi tutarını ve istediğiniz aylık ödemeyi örneğin şu şekilde gönderin:
10000 / 300`
    };
  }

  if (amount < 3500) {
    return {
      success: false,
      message: `Teşekkür ederiz.

Asgari kredi tutarı 3.500 €'dur.`
    };
  }

  if (amount > 300000) {
    return {
      success: false,
      message: `Teşekkür ederiz.

Azami kredi tutarı 300.000 €'dur.`
    };
  }

  if (desiredMonthly <= 0) {
    return {
      success: false,
      message: `Teşekkür ederiz.

Aylık taksit 0'dan büyük olmalıdır.`
    };
  }

  const minYears = 1;
  const maxYears = 25;
  const yearlyRate = 0.025;

  let bestYear = null;
  let bestMonthly = null;

  for (let year = minYears; year <= maxYears; year++) {
    const interestTotal = amount * yearlyRate * year;
    const totalRepayment = amount + interestTotal;
    const monthlyPayment = totalRepayment / (year * 12);

    // Choose the highest affordable monthly payment that does not exceed the desired monthly amount
    if (monthlyPayment <= desiredMonthly) {
      if (bestMonthly === null || monthlyPayment > bestMonthly) {
        bestMonthly = monthlyPayment;
        bestYear = year;
      }
    }
  }

  if (bestYear === null || bestMonthly === null) {
    return {
      success: false,
      message: `Teşekkür ederiz.

İstenen aylık taksit ile bu kredi tutarı için azami vade içinde maalesef bir teklif mümkün değildir.

Lütfen daha yüksek bir aylık ödeme tutarı veya daha düşük bir kredi tutarı düşünüp düşünmediğinizi bize bildirin.`
    };
  }

  const monthlyRounded = Number(bestMonthly.toFixed(2));
  const amountRounded = Number(amount.toFixed(2));

  return {
    success: true,
    bestYear: bestYear,
    monthlyRounded: monthlyRounded,
    amountRounded: amountRounded,
    message: `Az önce gerçekleştirdiğimiz telefon görüşmesi için teşekkür ederiz.

Telefonda üzerinde konuştuğumuz hesaplamanın özeti aşağıdadır:

Kredi tutarı: ${amountRounded} €
Vade: ${bestYear} yıl
Tahmini aylık taksit: ${monthlyRounded.toFixed(2)} €

Lütfen kontrol edip uygun bulmanız halinde bu sohbet üzerinden bize teyit edin; böylece süreci devam ettirmek için gerekli belgeleri size iletebiliriz.

Sonuçlar, hafta sonları hariç, 24 saat içinde paylaşılacaktır.`
  };
}

app.get("/", (req, res) => {
  res.send(`
<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Kredi Cevap Oluşturucu</title>
  <style>
    body {
      font-family: Arial, sans-serif;
      background: #f7f7f7;
      margin: 0;
      padding: 40px;
    }
    .container {
      max-width: 860px;
      margin: auto;
      background: white;
      padding: 24px;
      border-radius: 12px;
      box-shadow: 0 4px 18px rgba(0,0,0,0.08);
    }
    h1 {
      margin-top: 0;
    }
    textarea {
      width: 100%;
      min-height: 120px;
      padding: 12px;
      font-size: 16px;
      border: 1px solid #ccc;
      border-radius: 8px;
      box-sizing: border-box;
    }
    button {
      margin-top: 12px;
      padding: 12px 18px;
      font-size: 16px;
      border: none;
      border-radius: 8px;
      background: #0b57d0;
      color: white;
      cursor: pointer;
    }
    button:hover {
      background: #0847aa;
    }
    .output {
      margin-top: 20px;
    }
    pre {
      background: #f1f1f1;
      padding: 16px;
      border-radius: 8px;
      white-space: pre-wrap;
      word-wrap: break-word;
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>Kredi Cevap Oluşturucu</h1>
    <p>Müşteri metnini yapıştırın:</p>
    <p><strong>10000€ aylık ödeme 300€</strong> veya <strong>10.000 / 150</strong></p>

    <textarea id="inputText" placeholder="Müşteri mesajını buraya yapıştırın..."></textarea>
    <br>
    <button onclick="calculate()">Hesapla</button>

    <div class="output">
      <h2>Cevap Metni</h2>
      <pre id="result"></pre>
    </div>
  </div>

  <script>
    async function calculate() {
      const inputText = document.getElementById("inputText").value;

      const response = await fetch("/manual-calculate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ input: inputText })
      });

      const data = await response.json();
      document.getElementById("result").textContent = data.message || "Sonuç yok";
    }
  </script>
</body>
</html>
  `);
});

app.post("/manual-calculate", (req, res) => {
  try {
    const input = normalizeInput(req.body.input);
    const extracted = extractNumbers(input);

    if (!extracted) {
      return res.status(200).json({
        success: false,
        message: `Teşekkür ederiz.

Bilgilerinizi net olarak işleyemedik.

Lütfen kredi tutarını ve istediğiniz aylık ödemeyi örneğin şu şekilde gönderin:
10000 / 300`
      });
    }

    const amount = cleanNumber(extracted[0]);
    const desiredMonthly = cleanNumber(extracted[1]);
    const result = calculateOffer(amount, desiredMonthly);

    return res.status(200).json({
      success: result.success,
      message: result.message
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "İç sunucu hatası."
    });
  }
});

app.post("/calculate-loan", (req, res) => {
  try {
    const amount = cleanNumber(req.body.loan_amount);
    const desiredMonthly = cleanNumber(req.body.desired_monthly);
    const phone = req.body.phone ? String(req.body.phone).replace(/[^\d]/g, "") : "";

    const result = calculateOffer(amount, desiredMonthly);

    if (!result.success) {
      return res.status(200).json({
        success: true,
        phone: phone,
        loan_amount: "",
        desired_monthly: "",
        best_year: "",
        monthly_rate: "",
        offer_text: "",
        error_message: result.message
      });
    }

    return res.status(200).json({
      success: true,
      phone: phone,
      loan_amount: result.amountRounded.toFixed(2),
      desired_monthly: desiredMonthly.toFixed(2),
      best_year: String(result.bestYear),
      monthly_rate: result.monthlyRounded.toFixed(2),
      offer_text: result.message,
      error_message: ""
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error_message: "İç sunucu hatası."
    });
  }
});

app.post("/website-calculate", (req, res) => {
  try {
    const amount = cleanNumber(req.body.loan_amount);
    const desiredMonthly = cleanNumber(req.body.desired_monthly);

    const result = calculateOffer(amount, desiredMonthly);

    if (!result.success) {
      return res.status(200).json({
        success: false,
        loan_amount: "",
        best_year: "",
        monthly_rate: "",
        error_message: result.message
      });
    }

    return res.status(200).json({
      success: true,
      loan_amount: result.amountRounded.toFixed(2),
      best_year: String(result.bestYear),
      monthly_rate: result.monthlyRounded.toFixed(2),
      error_message: ""
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      loan_amount: "",
      best_year: "",
      monthly_rate: "",
      error_message: "İç sunucu hatası."
    });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log("Server running on port " + PORT);
});
