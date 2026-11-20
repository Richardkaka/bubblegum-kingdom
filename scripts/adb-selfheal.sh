#!/bin/zsh
# 真机通道自愈：等设备出现 → 立即截图取证 → 切换 adb 到无线，摆脱线缆抖动
export ANDROID_ADB_SERVER_PORT=5038
OUT=/tmp/adb-selfheal
mkdir -p $OUT
LOG=$OUT/monitor.log
SERIAL=3B15B6006L700000
SHOTDIR=/Users/momo/Documents/projects/bubblegum-kingdom/output/v1.0-finalization/realdevice-android-20261010

echo "[monitor] start $(date '+%H:%M:%S')" >> $LOG
prev=""
for i in {1..1800}; do
  now=$(adb devices 2>/dev/null | awk '$2=="device"{print $1}')
  if [ -n "$now" ] && [ "$now" != "$prev" ]; then
    echo "$(date '+%H:%M:%S') 上线: $now" >> $LOG
    prev=$now
    # 1) 立刻抓画面，抢在掉线前
    adb -s $SERIAL exec-out screencap -p > $SHOTDIR/rd-selfheal-$(date +%H%M%S).png 2>/dev/null
    adb -s $SERIAL shell "dumpsys window | grep mCurrentFocus" >> $LOG 2>&1
    adb -s $SERIAL shell "wm size; wm density" >> $LOG 2>&1
    # 2) 读 Wi-Fi 地址
    IP=$(adb -s $SERIAL shell "ip route 2>/dev/null | grep -oE 'src [0-9.]+' | awk '{print \$2}' | head -1" 2>/dev/null | tr -d '\r')
    SSID=$(adb -s $SERIAL shell "dumpsys wifi | grep -m1 'mWifiInfo' | cut -c1-160" 2>/dev/null | tr -d '\r')
    echo "$(date '+%H:%M:%S') IP=$IP SSID=$SSID" >> $LOG
    if [ -n "$IP" ]; then
      adb -s $SERIAL tcpip 5555 >> $LOG 2>&1
      sleep 4
      adb connect $IP:5555 >> $LOG 2>&1
      sleep 2
      if adb devices | grep -q "$IP:5555"; then
        echo "$(date '+%H:%M:%S') 无线通道建立成功 $IP:5555" >> $LOG
        adb -s $IP:5555 exec-out screencap -p > $SHOTDIR/rd-wireless-ok.png 2>/dev/null
        echo "$IP:5555" > $OUT/wireless-serial
        break
      else
        echo "$(date '+%H:%M:%S') 无线连接失败，继续等下一次上线" >> $LOG
      fi
    fi
  elif [ -z "$now" ] && [ -n "$prev" ]; then
    echo "$(date '+%H:%M:%S') 掉线（上次: $prev）" >> $LOG
    prev=""
  fi
  sleep 1
done
echo "[monitor] end $(date '+%H:%M:%S') devices=$(adb devices | tail -n +2 | tr '\n' ' ')" >> $LOG
