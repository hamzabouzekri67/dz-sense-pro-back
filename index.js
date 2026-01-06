const admin = require("firebase-admin");
const synaptic = require('synaptic');
const serviceAccount = require("./key.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL: "https://dz-sense-default-rtdb.europe-west1.firebasedatabase.app/"
});

const db = admin.database();
const rootRef = db.ref("DZ_SENSE");

const { Architect } = synaptic;
const lstmDattes = new Architect.LSTM(1, 6, 1);
const lstmFruits = new Architect.LSTM(1, 6, 1);

let historyDattes = [], historyFruits = [];
let errorsDattes = [], errorsFruits = []; 
let lastPredDattes = null;
let lastPredFruits = null;
const DATTES_LIMIT = 23.0; 
const FRUITS_LIMIT = 10.0; 

function updateHistory(historyArray, newTemp, time) {
    historyArray.push({ temp: newTemp, time: time });
    if (historyArray.length > 20) historyArray.shift();
    return historyArray;
}

function calculateMAE(errorArray, newError) {
    errorArray.push(newError);
    if (errorArray.length > 10) errorArray.shift(); 
    const sum = errorArray.reduce((a, b) => a + b, 0);
    return (sum / errorArray.length).toFixed(3);
}


function sendSensorData() {
    const timestamp = new Date().toLocaleTimeString('fr-DZ');
    const tempDates = (19 + Math.random() * 2).toFixed(1);
    const tempFruits = (14 + Math.random() * 5).toFixed(1);

    const currentTempD = parseFloat(tempDates);
    const currentTempF = parseFloat(tempFruits);

    historyDattes = updateHistory(historyDattes, currentTempD, timestamp);
    historyFruits = updateHistory(historyFruits, currentTempF, timestamp);

    let maeDattes = 0;
    if (lastPredDattes !== null) {
        let currentError = Math.abs(currentTempD - lastPredDattes);
        maeDattes = calculateMAE(errorsDattes, currentError);
    }

    let maeFruits = 0;
    if (lastPredFruits !== null) {
        let currentError = Math.abs(currentTempF - lastPredFruits);
        maeFruits = calculateMAE(errorsFruits, currentError);
    }

    const normD = currentTempD / 40;
    lstmDattes.activate([normD]);
    lstmDattes.propagate(0.2, [normD]); 
    lastPredDattes = (lstmDattes.activate([normD]) * 40).toFixed(1);

    const normF = currentTempF / 40;
    lstmFruits.activate([normF]);
    lstmFruits.propagate(0.2, [normF]);
    lastPredFruits = (lstmFruits.activate([normF]) * 40).toFixed(1);


    let statusD = "SÉCURISÉ";
    let alertD = false;

    if (lastPredDattes >= DATTES_LIMIT) {
        statusD = "⚠️ ALERTE: RISQUE PRÉVU";
        alertD = true;
    }

    let statusF = "SÉCURISÉ";
    let alertF = false;
    if (lastPredFruits >= FRUITS_LIMIT) {
        statusF = "⚠️ ALERTE: RISQUE PRÉVU";
        alertF = true;
    }

    const accD = Math.max(0, 100 - (maeDattes * 5)).toFixed(2);
    const accF = Math.max(0, 100 - (maeFruits * 5)).toFixed(2);

    rootRef.child("Shipment_01").update({
        current_temp: currentTempD,
        prediction_next: lastPredDattes,
        mae_error: maeDattes + "°C", 
        ai_accuracy: accD + "%",
        history: historyDattes,
        status: statusD,
        last_sync: timestamp
    });

    rootRef.child("Shipment_02").update({
        current_temp: currentTempF,
        prediction_next: lastPredFruits,
        mae_error: maeFruits + "°C",
        ai_accuracy: accF + "%",
        last_sync: timestamp,
        history: historyFruits,
        status: statusF,
    });
}

setInterval(sendSensorData, 3000);