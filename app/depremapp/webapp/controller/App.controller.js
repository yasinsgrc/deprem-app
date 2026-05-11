sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageToast",
    "sap/ui/model/json/JSONModel"
], function (Controller, MessageToast, JSONModel) {
    "use strict";
    return Controller.extend("depremapp.controller.App", {

        // ─── FORMATLAYICILAR ──────────────────────────────────
        formatDepremSeverity: function (magnitude) {
            if (!magnitude) return "None";
            if (magnitude < 2.0) return "Success";
            if (magnitude < 4.0) return "Warning";
            if (magnitude < 5.0) return "Error";
            return "Indication10";
        },
        formatBuyukluk: function (magnitude) {
            if (magnitude === null || magnitude === undefined) return "N/A";
            return parseFloat(magnitude).toFixed(1);
        },
        formatYakinlik: function (depth) {
            if (!depth) return "Bilinmiyor";
            if (depth < 5) return "⚠️ Çok Yakın";
            if (depth < 10) return "Yakın";
            if (depth < 30) return "Orta";
            if (depth < 70) return "Derin";
            return "Çok Derin";
        },
        formatSaat: function (dateTime) {
            if (!dateTime) return "";
            try { return dateTime.split("T")[1].substring(0, 5); }
            catch (e) { return ""; }
        },
        formatTarih: function (dateTime) {
            if (!dateTime) return "";
            try { return dateTime.split("T")[0].split("-").reverse().join("."); }
            catch (e) { return ""; }
        },

        // ─── INIT ────────────────────────────────────────────
        onInit: function () {
            this.getView().setModel(new JSONModel({
                depremler: [],
                toplamDeprem: 0,
                enBuyukMag: 0,
                enBuyukKonum: "-",
                enBuyukRenk: "Neutral",
                ortBuyukluk: 0,
                tehlikeliSayi: 0,
                tehlikeliRenk: "Good",
                tileState: "Loaded"
            }), "view");
            this._mapInitialized = false;
            this._loadDepremData();
        },

        // ─── VERİ YÜKLEME ────────────────────────────────────
        _loadDepremData: function (startDate, endDate, province) {
            const oViewModel = this.getView().getModel("view");

            let url = "/api/depremler";
            const params = [];
            if (startDate) params.push(`start=${startDate}`);
            if (endDate) params.push(`end=${endDate}`);
            if (province && province !== "ALL") params.push(`province=${encodeURIComponent(province)}`);
            if (params.length > 0) url += "?" + params.join("&");

            fetch(url)
                .then(response => {
                    if (!response.ok) throw new Error("HTTP: " + response.status);
                    return response.json();
                })
                .then(data => {
                    const depremler = data.value || [];
                    oViewModel.setProperty("/depremler", depremler);
                    MessageToast.show(depremler.length + " deprem verisi yüklendi");

                    // Özet kartları güncelle
                    this._updateSummaryCards(depremler);

                    // 4.0+ deprem uyarısı
                    const tehlikeli = depremler.filter(d => parseFloat(d.magnitude) >= 4.0);
                    if (tehlikeli.length > 0) {
                        const enKotu = tehlikeli[0];
                        sap.m.MessageBox.warning(
                            `⚠️ ${tehlikeli.length} adet 4.0+ büyüklüğünde deprem tespit edildi!\n\n` +
                            `En büyüğü: ${parseFloat(enKotu.magnitude).toFixed(1)}M\n` +
                            `Konum: ${enKotu.location}\n` +
                            `Saat: ${enKotu.date ? enKotu.date.split("T")[1].substring(0, 5) : ""}`,
                            { title: "⚠️ Büyük Deprem Uyarısı" }
                        );
                    }

                    // Harita sekmesi açıksa haritayı güncelle
                    const tabBar = this.byId("mainTabBar");
                    if (tabBar) {
                        const key = tabBar.getSelectedKey();
                        if (key === "harita") this._updateMap(depremler);
                        if (key === "grafik") this._updateChart(depremler);
                    }
                })
                .catch(error => {
                    console.error("Hata:", error);
                    MessageToast.show("Veri yüklenemedi: " + error.message);
                });
        },

        // ─── FİLTRE BUTONLARI ────────────────────────────────
        onSearch: function () {
            const startDatePicker = this.byId("startDate");
            const endDatePicker = this.byId("endDate");
            const provinceSelect = this.byId("provinceSelect");

            function formatDate(d) {
                if (!d) return '';
                const yyyy = d.getFullYear();
                const mm = String(d.getMonth() + 1).padStart(2, '0');
                const dd = String(d.getDate()).padStart(2, '0');
                return `${yyyy}-${mm}-${dd}`;
            }

            const startDate = formatDate(startDatePicker.getDateValue());
            const endDate = formatDate(endDatePicker.getDateValue());
            const province = provinceSelect.getSelectedKey();

            if (startDate && endDate && startDate > endDate) {
                MessageToast.show("Başlangıç tarihi bitiş tarihinden büyük olamaz!");
                return;
            }
            this._loadDepremData(startDate, endDate, province);
        },

        onClearFilter: function () {
            this.byId("startDate").setValue("");
            this.byId("endDate").setValue("");
            this.byId("provinceSelect").setSelectedKey("ALL");
            this._loadDepremData();
        },

        onRefresh: function () {
            this.onClearFilter();
        },

        // ─── TAB SEÇİMİ ──────────────────────────────────────
        onTabSelect: function (oEvent) {
            const key = oEvent.getParameter("key");
            if (key === "harita") {
                const depremler = this.getView().getModel("view").getProperty("/depremler");
                // Kısa gecikme: HTML elementi DOM'a yerleşsin
                setTimeout(() => {
                    this._initMap(depremler);
                }, 300);
            }
        },

        // ─── HARİTA BAŞLATMA ─────────────────────────────────
        _initMap: function (depremler) {
            // Leaflet zaten yüklüyse tekrar yükleme
            if (window.L) {
                this._renderMap(depremler);
                return;
            }

            // Leaflet CSS yükle
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
            document.head.appendChild(link);

            // Leaflet JS yükle
            const script = document.createElement("script");
            script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
            script.onload = () => {
                this._renderMap(depremler);
            };
            document.head.appendChild(script);
        },

        // ─── HARİTAYI ÇIZME ─────────────────────────────────
        _renderMap: function (depremler) {
            const mapDiv = document.getElementById("leafletMap");
            if (!mapDiv) return;

            // Önceki haritayı temizle
            if (this._leafletMap) {
                this._leafletMap.remove();
                this._leafletMap = null;
            }

            // Haritayı oluştur — Türkiye merkezi
            const map = window.L.map("leafletMap").setView([39.0, 35.0], 6);
            this._leafletMap = map;

            // OpenStreetMap katmanı ekle
            window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
                attribution: "© OpenStreetMap contributors"
            }).addTo(map);

            // Her deprem için marker ekle
            depremler.forEach(deprem => {
                const lat = parseFloat(deprem.latitude);
                const lng = parseFloat(deprem.longitude);
                if (!lat || !lng) return;

                const mag = parseFloat(deprem.magnitude);
                const color = mag < 2 ? "#2ecc71" :
                    mag < 4 ? "#f39c12" :
                        mag < 5 ? "#e74c3c" : "#8e44ad";
                const radius = Math.max(mag * 3, 5);

                const circle = window.L.circleMarker([lat, lng], {
                    radius: radius,
                    fillColor: color,
                    color: "#fff",
                    weight: 1,
                    opacity: 1,
                    fillOpacity: 0.8
                }).addTo(map);

                // Popup içeriği
                circle.bindPopup(`
                    <b>${deprem.location}</b><br/>
                    <b>Büyüklük:</b> ${mag.toFixed(1)} M<br/>
                    <b>Derinlik:</b> ${deprem.depth} km<br/>
                    <b>Saat:</b> ${deprem.date ? deprem.date.split("T")[1].substring(0, 5) : ""}
                `);
            });
        },

        // ─── HARİTAYI GÜNCELLE ───────────────────────────────
        _updateMap: function (depremler) {
            if (window.L) {
                this._renderMap(depremler);
            }
        },
        // ─── TAB SEÇİMİ — GRAFİĞİ DE HANDLE ET ─────────────
        // onTabSelect fonksiyonunu tamamen şununla değiştir:
        onTabSelect: function (oEvent) {
            const key = oEvent.getParameter("key");
            const depremler = this.getView().getModel("view").getProperty("/depremler");

            if (key === "harita") {
                setTimeout(() => { this._initMap(depremler); }, 300);
            } else if (key === "grafik") {
                setTimeout(() => { this._initChart(depremler); }, 300);
            }
        },

        // ─── GRAFİK BAŞLATMA ─────────────────────────────────
        _initChart: function (depremler) {
            if (window.Chart) {
                this._renderChart(depremler);
                return;
            }
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js";
            script.onload = () => { this._renderChart(depremler); };
            document.head.appendChild(script);
        },

        // ─── GRAFİĞİ ÇİZ ─────────────────────────────────────
        _renderChart: function (depremler) {
            const canvas = document.getElementById("depremChart");
            if (!canvas) return;

            // Önceki grafiği temizle
            if (this._chart) {
                this._chart.destroy();
                this._chart = null;
            }

            // Büyüklük aralıklarına göre say
            const araliklar = {
                "0-1": 0, "1-2": 0, "2-3": 0,
                "3-4": 0, "4-5": 0, "5+": 0
            };
            depremler.forEach(d => {
                const m = parseFloat(d.magnitude);
                if (m < 1) araliklar["0-1"]++;
                else if (m < 2) araliklar["1-2"]++;
                else if (m < 3) araliklar["2-3"]++;
                else if (m < 4) araliklar["3-4"]++;
                else if (m < 5) araliklar["4-5"]++;
                else araliklar["5+"]++;
            });

            // Saate göre dağılım için veri hazırla
            const saatler = {};
            depremler.forEach(d => {
                if (!d.date) return;
                const saat = d.date.split("T")[1]?.substring(0, 2) + ":00";
                saatler[saat] = (saatler[saat] || 0) + 1;
            });
            const saatLabels = Object.keys(saatler).sort();
            const saatData = saatLabels.map(s => saatler[s]);

            // Grafik oluştur
            this._chart = new window.Chart(canvas, {
                type: "bar",
                data: {
                    labels: saatLabels,
                    datasets: [
                        {
                            label: "Deprem Sayısı (Saate Göre)",
                            data: saatData,
                            backgroundColor: saatData.map((_, i) => {
                                const colors = [
                                    "#3498db", "#2ecc71", "#e74c3c",
                                    "#f39c12", "#9b59b6", "#1abc9c"
                                ];
                                return colors[i % colors.length];
                            }),
                            borderRadius: 6,
                            borderWidth: 1
                        }
                    ]
                },
                options: {
                    responsive: true,
                    plugins: {
                        legend: { display: true },
                        title: {
                            display: true,
                            text: `Saatlik Deprem Dağılımı (Toplam: ${depremler.length})`,
                            font: { size: 16 }
                        },
                        tooltip: {
                            callbacks: {
                                title: function (items) {
                                    return `🕐 Saat: ${items[0].label}`;
                                },
                                afterBody: function (items) {
                                    const saat = items[0].label.substring(0, 2);
                                    const buSaatDepremleri = depremler.filter(d =>
                                        d.date && d.date.split("T")[1]?.startsWith(saat)
                                    );
                                    const mags = buSaatDepremleri.map(d => parseFloat(d.magnitude));
                                    const enBuyuk = Math.max(...mags).toFixed(1);
                                    const ortalama = (mags.reduce((a, b) => a + b, 0) / mags.length).toFixed(1);
                                    const enBuyukDeprem = buSaatDepremleri.find(
                                        d => parseFloat(d.magnitude) === Math.max(...mags)
                                    );
                                    return [
                                        `📍 En büyük: ${enBuyuk}M — ${enBuyukDeprem?.location || ""}`,
                                        `📊 Ortalama büyüklük: ${ortalama}M`
                                    ];
                                },
                                label: function (item) {
                                    return `🔢 Deprem sayısı: ${item.raw}`;
                                }
                            }
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true,
                            ticks: { stepSize: 1 },
                            title: { display: true, text: "Deprem Sayısı" }
                        },
                        x: {
                            title: { display: true, text: "Saat" }
                        }
                    }
                }
            });

            // ─── PASTA GRAFİĞİ ───────────────────────────────
            const pieCanvas = document.getElementById("depremPie");
            if (pieCanvas) {
                if (this._pieChart) {
                    this._pieChart.destroy();
                    this._pieChart = null;
                }

                const pieData = Object.values(araliklar);
                const pieLabels = Object.keys(araliklar);

                this._pieChart = new window.Chart(pieCanvas, {
                    type: "doughnut",
                    data: {
                        labels: pieLabels.map(l => `${l} M`),
                        datasets: [{
                            data: pieData,
                            backgroundColor: [
                                "#2ecc71",  // 0-1 yeşil
                                "#3498db",  // 1-2 mavi
                                "#f39c12",  // 2-3 turuncu
                                "#e67e22",  // 3-4 koyu turuncu
                                "#e74c3c",  // 4-5 kırmızı
                                "#8e44ad"   // 5+  mor
                            ],
                            borderWidth: 2,
                            borderColor: "#fff"
                        }]
                    },
                    options: {
                        responsive: true,
                        plugins: {
                            legend: {
                                position: "bottom",
                                labels: { font: { size: 13 } }
                            },
                            title: {
                                display: true,
                                text: "Büyüklük Dağılımı",
                                font: { size: 16 }
                            },
                            tooltip: {
                                callbacks: {
                                    label: function (item) {
                                        const total = item.dataset.data.reduce((a, b) => a + b, 0);
                                        const pct = ((item.raw / total) * 100).toFixed(1);
                                        return ` ${item.label}: ${item.raw} deprem (${pct}%)`;
                                    }
                                }
                            }
                        }
                    }
                });
            }

        },


        // _loadDepremData içinde harita güncellemesinin yanına grafik güncellemesi ekle:
        _updateChart: function (depremler) {
            if (window.Chart) {
                this._renderChart(depremler);
            }
        },
        // ─── ÖZET KARTLARI GÜNCELLE ──────────────────────────
        _updateSummaryCards: function (depremler) {
            const oViewModel = this.getView().getModel("view");
            if (!depremler || depremler.length === 0) {
                oViewModel.setProperty("/toplamDeprem", 0);
                oViewModel.setProperty("/enBuyukMag", 0);
                oViewModel.setProperty("/enBuyukKonum", "-");
                oViewModel.setProperty("/enBuyukRenk", "Neutral");
                oViewModel.setProperty("/ortBuyukluk", 0);
                oViewModel.setProperty("/tehlikeliSayi", 0);
                oViewModel.setProperty("/tehlikeliRenk", "Good");
                return;
            }

            const mags = depremler.map(d => parseFloat(d.magnitude) || 0);
            const enBuyuk = Math.max(...mags);
            const ortalama = (mags.reduce((a, b) => a + b, 0) / mags.length).toFixed(1);
            const tehlikeli = depremler.filter(d => parseFloat(d.magnitude) >= 4.0).length;
            const enBuyukD = depremler.find(d => parseFloat(d.magnitude) === enBuyuk);

            // Büyüklüğe göre renk
            const magRenk = enBuyuk < 2 ? "Good" :
                enBuyuk < 4 ? "Critical" : "Error";

            oViewModel.setProperty("/toplamDeprem", depremler.length);
            oViewModel.setProperty("/enBuyukMag", enBuyuk.toFixed(1));
            oViewModel.setProperty("/enBuyukKonum", enBuyukD?.location || "-");
            oViewModel.setProperty("/enBuyukRenk", magRenk);
            oViewModel.setProperty("/ortBuyukluk", ortalama);
            oViewModel.setProperty("/tehlikeliSayi", tehlikeli);
            oViewModel.setProperty("/tehlikeliRenk", tehlikeli > 0 ? "Error" : "Good");
        },
    });
});