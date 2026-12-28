import { level } from "./editor-model";
export const defaults = { title: "星港快递", speed: 240, seconds: 30, goal: 5, mode: "delivery" };
export function parseRules(text: string): typeof defaults {
  const {
    title,
    speed,
    seconds,
    goal,
    mode = "delivery",
  } = JSON.parse(
    text
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```$/, ""),
  );
  if (
    !["delivery", "collect", "sprint"].includes(mode) ||
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 80 ||
    ![speed, seconds, goal].every(Number.isInteger) ||
    speed < 80 ||
    speed > 500 ||
    seconds < 5 ||
    seconds > 120 ||
    goal < 1 ||
    goal > 20
  )
    throw new Error("需要标题、速度 80–500、时限 5–120 秒、目标 1–20 次");
  return { title, speed, seconds, goal, mode };
}

export function webPage(
  rules: typeof defaults,
  runtime: string,
  license: string,
  image?: string,
  audio?: string,
  assets?: {
    tiles?: number[];
    animation?: { width: number; height: number; count: number; fps: number };
  },
) {
  const config = JSON.stringify({
    ...rules,
    image,
    audio,
    map: assets?.tiles ? level(assets.tiles) : undefined,
    animation: assets?.animation,
  }).replaceAll("<", "\\u003c");
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';img-src data: blob:;media-src data: blob:"><style>body{margin:0;background:#101b33}canvas{display:block;width:100%;height:auto;touch-action:none}</style><body><script>${runtime.replace(/<\/script/gi, "<\\/script")}
</script><script>
const spec=${config};document.title=spec.title;
const effect=spec.audio?new Audio(spec.audio):null;
let ship,port,destination,score,deadline,label,finished;
const map=spec.map,animation=spec.animation;
const collect=spec.mode==='collect',sprint=spec.mode==='sprint',tokens=[];
const center=cell=>[cell%20*40+20,Math.floor(cell/20)*40+20];
const spawn=map?center(map.spawn):[100,220];
const station=number=>map?center(map.ports[number%map.ports.length]):number?[number%2?110:665,90+number*97%260]:[665,220];
function blocked(x,y){
if(!map)return false;
for(const dx of [-12,12])for(const dy of [-12,12]){
const col=Math.floor((x+dx)/40),row=Math.floor((y+dy)/40);
if(col<0||col>=20||row<0||row>=11||map.tiles[row*20+col]===1)return true;
}
return false;
}
function create(){
for(let index=0;index<110;index++)this.add.circle((index*137)%800,(index*73)%440,index%3===0?1.5:1,0xb4d9ec,0.65);
if(map)map.tiles.forEach((tile,index)=>{if(tile===1)this.add.rectangle(...center(index),39,39,0x627995)});
port=this.add.circle(665,220,map?16:28,0x62edbf,.16).setStrokeStyle(4,0x62edbf);
if(collect){port.setVisible(false);for(let index=0;index<(map?map.ports.length:spec.goal);index++){
const position=map?station(index):[210+index%5*115,80+Math.floor(index/5)*90];
tokens.push(this.add.circle(...position,13,0xffcb62).setStrokeStyle(3,0xffefba))}}
ship=this.add.triangle(100,220,0,0,42,18,0,36,0xffbc61);
if(map)ship.setScale?.(.6);
if(spec.image){const sprite=new Image();sprite.onload=()=>{if(!this.sys.isActive())return;
if(animation)this.textures.addSpriteSheet('ship',sprite,{frameWidth:animation.width,frameHeight:animation.height});else this.textures.addImage('ship',sprite);
const replacement=this.add.image(ship.x,ship.y,'ship').setScale((map?24:48)/Math.max(animation?.width??sprite.width,sprite.height));ship.destroy();ship=replacement};sprite.src=spec.image}
label=this.add.text(22,16,'',{fontSize:'21px',fontFamily:'sans-serif',color:'#f2f9ff'}).setDepth(3);
this.add.text(22,405,collect?'收集全部能量':sprint?'限时巡航 · 挑战最高分':'点击移动 · 抵达绿色星港',{fontSize:'16px',fontFamily:'sans-serif',color:'#adc3dd'});
const reset=()=>{finished=false;score=0;deadline=null;tokens.forEach(token=>token.setVisible(true));ship.setPosition(...spawn);port.setPosition(...station(0));destination={x:spawn[0],y:spawn[1]}};
reset();this.input.on('pointerdown',pointer=>{if(finished)reset();if(deadline===null)deadline=this.time.now+spec.seconds*1000;destination={x:pointer.x,y:pointer.y}});
}
function update(time,delta){
if(finished)return;
const remaining=deadline===null?spec.seconds:Math.max(0,Math.ceil((deadline-time)/1000));
const distance=Phaser.Math.Distance.Between(ship.x,ship.y,destination.x,destination.y);
if(animation&&ship.texture?.key==='ship')ship.setFrame(Math.floor(time*animation.fps/1000)%animation.count);
if(distance>0){const travel=Math.min(distance,spec.speed*delta/1000),steps=Math.ceil(travel/6);
const dx=(destination.x-ship.x)*travel/distance/steps,dy=(destination.y-ship.y)*travel/distance/steps;
for(let step=0;step<steps;step++){if(!blocked(ship.x+dx,ship.y))ship.x+=dx;if(!blocked(ship.x,ship.y+dy))ship.y+=dy}}
const reached=target=>Phaser.Math.Distance.Between(ship.x,ship.y,target.x,target.y)<(map?16:26);
const target=collect?tokens.find(token=>token.visible&&reached(token)):reached(port)?port:null;
if(remaining&&target){score++;if(collect)target.setVisible(false);else port.setPosition(...station(score));if(effect){effect.currentTime=0;effect.play().catch(()=>{})}}
const goal=collect?tokens.length:spec.goal,won=!sprint&&score>=goal;
finished=won||remaining===0;
label.setText(finished?(won?(collect?'收集完成':'送达完成'):'时间到')+' · '+score+' 分 · 点击重玩':spec.title.slice(0,20)+'    '+score+(sprint?' 分':' / '+goal)+'     '+remaining+' s');
}
new Phaser.Game({type:Phaser.AUTO,width:800,height:440,backgroundColor:'#101b33',pixelArt:true,scene:{create,update}});
</script><template>${license.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</template></body></html>`;
}

export function engineFiles({ speed, seconds, goal }: typeof defaults) {
  return {
    "delivery.gd": `extends Node2D
@export var ship: Node2D
@export var port: Node2D
@export var effect: AudioStreamPlayer
var remaining := ${seconds}.0
var score := 0
func _process(delta):
    if remaining <= 0 or score >= ${goal}: return
    remaining -= delta
    ship.position = ship.position.move_toward(get_local_mouse_position(), ${speed} * delta)
    if ship.position.distance_to(port.position) < 32:
        score += 1
        port.position = Vector2(110 if score % 2 else 665, 90 + score * 97 % 260)
        if effect: effect.play()
`,
    "Delivery.cs": `using UnityEngine;
public class Delivery : MonoBehaviour {
    public Transform port;
    public AudioSource effect;
    float remaining = ${seconds}f;
    int score;
    void Update() {
        if (remaining <= 0 || score >= ${goal} || !port || !Camera.main) return;
        remaining -= Time.deltaTime;
        var target = Camera.main.ScreenToWorldPoint(Input.mousePosition);
        target.z = transform.position.z;
        transform.position = Vector3.MoveTowards(transform.position, target, ${speed}f / 100f * Time.deltaTime);
        if (Vector3.Distance(transform.position,port.position) < .32f) {
            score++;
            port.position = new Vector3(score%2==1?-2.9f:2.65f,(90+score*97%260-220)/100f,target.z);
            if (effect) effect.Play();
        }
    }
}`,
    "DeliveryActor.h": `#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "DeliveryActor.generated.h"
UCLASS()
class ADeliveryActor : public AActor {
    GENERATED_BODY()
public:
    ADeliveryActor();
    virtual void Tick(float DeltaSeconds) override;
    UPROPERTY(EditAnywhere) AActor* Ship = nullptr;
    UPROPERTY(EditAnywhere) AActor* Port = nullptr;
    UPROPERTY(EditAnywhere) class USoundBase* Effect = nullptr;
    float Remaining = ${seconds}.f;
    int32 Score = 0;
};`,
    "DeliveryActor.cpp": `#include "DeliveryActor.h"
#include "Kismet/GameplayStatics.h"
#include "GameFramework/PlayerController.h"
#include "Sound/SoundBase.h"
ADeliveryActor::ADeliveryActor(){PrimaryActorTick.bCanEverTick=true;}
void ADeliveryActor::Tick(float DeltaSeconds){
    Super::Tick(DeltaSeconds);
    if(!IsValid(Ship)||!IsValid(Port)||Remaining<=0||Score>=${goal}) return;
    Remaining-=DeltaSeconds;
    auto* Controller=UGameplayStatics::GetPlayerController(this,0);
    FHitResult Hit;
    if(Controller&&Controller->GetHitResultUnderCursor(ECC_Visibility,false,Hit)){
        FVector Target=Hit.Location;
        Target.Z=Ship->GetActorLocation().Z;
        Ship->SetActorLocation(FMath::VInterpConstantTo(Ship->GetActorLocation(),Target,DeltaSeconds,${speed}.f));
    }
    if(Ship->GetDistanceTo(Port)<32.f){
        ++Score;
        Port->SetActorLocation(GetActorLocation()+FVector(Score%2?-290:265,Score*97%260-130,0));
        if(Effect) UGameplayStatics::PlaySound2D(this,Effect);
    }
}`,
  };
}
