const {createApp, ref, onMounted} = Vue;

createApp({
  setup() {
    if (!Auth.requireAuth()) return {};

    const el = document.getElementById('app');
    const orderId = el.dataset.orderId;
    const paymentResult = ref(el.dataset.paymentResult || null);

    const order = ref(null);
    const loading = ref(true);
    const paying = ref(false);

    const statusMap = {
      pending: {label: '待付款', cls: 'bg-apricot/20 text-apricot'},
      paid: {label: '已付款', cls: 'bg-sage/20 text-sage'},
      failed: {label: '付款失敗', cls: 'bg-red-100 text-red-600'},
    };

    const paymentMessages = {
      success: {text: '付款成功！感謝您的購買。', cls: 'bg-sage/10 text-sage border border-sage/20'},
      failed: {text: '付款失敗，請重試。', cls: 'bg-red-50 text-red-600 border border-red-100'},
      cancel: {text: '付款已取消。', cls: 'bg-apricot/10 text-apricot border border-apricot/20'},
      pending: {
        text: '尚未收到付款結果。若已完成付款，請稍後按「重新查詢付款狀態」（信用卡可能需要數分鐘；ATM / 超商代碼需完成繳費後才會更新）。',
        cls: 'bg-apricot/10 text-apricot border border-apricot/20',
      },
    };

    const redirecting = ref(false);
    const querying = ref(false);

    async function goToEcpay() {
      if (!order.value || redirecting.value) return;
      redirecting.value = true;
      try {
        const res = await apiFetch('/api/orders/' + order.value.id + '/ecpay/checkout', {method: 'POST'});
        // 綠界規定須由前端 form POST 導轉至付款頁
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = res.data.action;
        Object.keys(res.data.fields).forEach(function(key) {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = key;
          input.value = res.data.fields[key];
          form.appendChild(input);
        });
        document.body.appendChild(form);
        form.submit();
      } catch (e) {
        Notification.show(e?.data?.message || '無法建立綠界付款', 'error');
        redirecting.value = false;
      }
    }

    async function queryPayment() {
      if (!order.value || querying.value) return;
      querying.value = true;
      try {
        const res = await apiFetch('/api/orders/' + order.value.id + '/ecpay/query', {method: 'POST'});
        order.value = res.data;
        paymentResult.value = res.data.payment_result;
      } catch (e) {
        Notification.show(e?.data?.message || '查詢付款狀態失敗', 'error');
      } finally {
        querying.value = false;
      }
    }

    async function simulatePay(action) {
      if (!order.value || paying.value) return;
      paying.value = true;
      try {
        const res = await apiFetch('/api/orders/' + order.value.id + '/pay', {
          method: 'PATCH',
          body: JSON.stringify({action}),
        });
        order.value = res.data;
        paymentResult.value = action === 'success' ? 'success' : 'failed';
      } catch (e) {
        Notification.show('付款處理失敗', 'error');
      } finally {
        paying.value = false;
      }
    }

    function handlePaySuccess() {
      simulatePay('success');
    }
    function handlePayFail() {
      simulatePay('fail');
    }

    onMounted(async function() {
      try {
        const res = await apiFetch('/api/orders/' + orderId);
        order.value = res.data;
      } catch (e) {
        Notification.show('載入訂單失敗', 'error');
      } finally {
        loading.value = false;
      }
    });

    return {
      order, loading, paying, paymentResult, statusMap, paymentMessages,
      handlePaySuccess, handlePayFail, redirecting, querying,
      goToEcpay, queryPayment,
    };
  },
}).mount('#app');
